import cors from "@fastify/cors";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import type { IncomingHttpHeaders } from "node:http";
import { randomUUID } from "node:crypto";
import type {
  AppointmentCandidate,
  AppointmentCandidateInput,
  ConsultationCase,
  ExpertActionCallback,
  ExpertInvitationDelivery,
  ExpertInvitationReceipt,
  ExpertProfile,
  ExpertSession
} from "./domain/contracts.js";
import {
  ExpertWorkflowError,
  applyExpertAction,
  summarizeWorkbench,
  type ExpertAction,
  validateAppointmentCandidateInputs
} from "./domain/workflow.js";
import { createAdminClient, type AdminClient, type AdminClientResult } from "./integrations/admin-client.js";
import { createDoctorClient, type DoctorClient } from "./integrations/doctor-client.js";
import { createMemberClient, type ExpertMember, type MemberClient, type MemberClientResult } from "./integrations/member-client.js";
import { createRepository, type ExpertRepository } from "./repositories/memory.js";

const appointmentCandidateInputSchema = z.object({
  startsAt: z.string().trim().datetime({ offset: true }),
  endsAt: z.string().trim().datetime({ offset: true }),
  holdExpiresAt: z.string().trim().datetime({ offset: true })
});

const appointmentCandidateListSchema = z.array(appointmentCandidateInputSchema);

const appointmentCandidatesSchema = z
  .object({
    candidates: appointmentCandidateListSchema.optional(),
    appointmentCandidates: appointmentCandidateListSchema.optional()
  })
  .superRefine((body, context) => {
    if (!body.candidates && !body.appointmentCandidates) {
      context.addIssue({
        code: "custom",
        path: ["appointmentCandidates"],
        message: "appointment candidates are required"
      });
    }
  });

const candidateBookSchema = z.object({
  caseId: z.string().trim().min(1),
  doctorId: z.string().trim().min(1),
  selectionId: z.string().trim().min(1)
});

const candidateReleaseSchema = z.object({
  caseId: z.string().trim().min(1),
  doctorId: z.string().trim().min(1),
  releaseId: z.string().trim().min(1)
});

const opinionSchema = z.object({
  diagnosisSuggestion: z.string().min(1),
  examinationSuggestion: z.string().optional(),
  treatmentSuggestion: z.string().min(1),
  referralSuggestion: z.string().optional(),
  riskNotice: z.string().optional(),
  followUpSuggestion: z.string().optional()
});

const loginSchema = z
  .object({
    mobile: z.string().trim().regex(/^1\d{10}$/, "mobile must be a valid mainland China phone number"),
    password: z.string().min(1)
  })
  .strict();

const profileSchema = z.object({
  hospital: z.string().min(1),
  department: z.string().min(1),
  title: z.string().min(1),
  specialties: z.array(z.string()).min(1),
  availableSlots: z.array(z.string()).default([]),
  availabilityConsent: z.literal(true, { error: "必须同意参与会诊并允许接诊" })
});

const attachmentSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["consultation_consent", "lab_report", "imaging", "ecg", "medication_list", "tongue_face", "other"]),
  name: z.string().min(1),
  fileUrl: z.string().optional(),
  description: z.string().optional(),
  uploadedBy: z.string().min(1),
  uploadedAt: z.string().min(1)
});

const invitationDeliverySchema = z.object({
  invitationId: z.string().min(1),
  caseId: z.string().min(1),
  caseNo: z.string().min(1),
  expertId: z.string().min(1),
  priority: z.enum(["normal", "urgent"]),
  patient: z.object({
    name: z.string().min(1),
    gender: z.enum(["男", "女", "未知"]),
    age: z.number(),
    phoneMasked: z.string().optional(),
    idNoMasked: z.string().optional(),
    allergyHistory: z.string().optional(),
    pastHistory: z.string().optional()
  }),
  chiefComplaint: z.string().min(1),
  consultationPurpose: z.string().min(1),
  attachments: z.array(attachmentSchema),
  invitedAt: z.string().min(1)
});

export interface BuildServerOptions {
  internalServiceToken?: string;
  doctorClient?: DoctorClient;
  adminClient?: AdminClient;
  memberClient?: MemberClient;
  requireSessionAuth?: boolean;
  requireMemberValidation?: boolean;
}

export function buildServer(repository: ExpertRepository = createRepository(), options: BuildServerOptions = {}) {
  const app = Fastify({ logger: false });
  const internalServiceToken = options.internalServiceToken ?? process.env.X_INTERNAL_SERVICE_TOKEN;
  const requireSessionAuth = options.requireSessionAuth ?? true;
  const doctorClient =
    options.doctorClient ??
    createDoctorClient({
      baseUrl: process.env.DOCTOR_API_BASE_URL,
      internalServiceToken
    });
  const adminClient =
    options.adminClient ??
    createAdminClient({
      baseUrl: process.env.ADMIN_API_BASE_URL,
      internalServiceToken
    });
  const memberClient =
    options.memberClient ??
    createMemberClient({
      baseUrl: process.env.ADMIN_API_BASE_URL,
      internalServiceToken
    });
  const requireMemberValidation =
    options.requireMemberValidation ?? process.env.NODE_ENV !== "test";

  void app.register(cors, {
    origin: true
  });

  const expertSessionGuard = async (request: FastifyRequest, reply: FastifyReply) => {
    const session = resolveRequestSession(repository, request.headers, requireSessionAuth);
    if (session) {
      (request as ExpertSessionRequest).expertSession = session;
      return;
    }

    reply.code(401).send({
      code: "EXPERT_SESSION_REQUIRED",
      message: "A valid expert session is required"
    });
  };

  const activeExpertGuard = async (request: FastifyRequest, reply: FastifyReply) => {
    const session = requireRequestSession(request);
    if (session.memberStatus && session.memberStatus !== "active") {
      return reply.code(403).send({ code: "EXPERT_MEMBER_INACTIVE", message: "当前专家成员已停用，不能办理新业务" });
    }
    if (session.memberRoleType && session.memberRoleType !== "expert") {
      return reply.code(403).send({ code: "EXPERT_MEMBER_ROLE_MISMATCH", message: "当前成员不是专家身份" });
    }
    if (!isAvailableForConsultation(session.expert)) {
      return reply.code(403).send({ code: "EXPERT_AVAILABILITY_REQUIRED", message: "请先补充资料并同意接诊后再办理会诊" });
    }
    if (!requireMemberValidation) {
      return;
    }
    const memberResult = await memberClient.getStatus({
      role: "expert",
      memberId: session.expert.id,
      ...(session.mobile ? { mobile: session.mobile } : {})
    });
    const blocked = memberResultError(memberResult);
    if (blocked) {
      return reply.code(blocked.status).send(blocked.body);
    }
    session.memberStatus = memberResult.data!.status;
    session.memberRoleType = memberResult.data!.roleType;
    session.mobile = memberResult.data!.mobile;
    session.expert = { ...session.expert, ...profileFromMember(memberResult.data!) };
    if (!isAvailableForConsultation(session.expert)) {
      return reply.code(403).send({ code: "EXPERT_AVAILABILITY_REQUIRED", message: "请先补充资料并同意接诊后再办理会诊" });
    }
    await repository.saveSession(session);
  };

  app.get("/health", async () => ({
    ok: true,
    service: "expert-api"
  }));

  app.post("/api/auth/wechat-login", async (_request, reply) =>
    reply.code(410).send({
      code: "WECHAT_LOGIN_DEPRECATED",
      message: "专家端已改用手机号登录"
    })
  );

  app.post("/api/auth/login", async (request, reply) => {
    const parsedCredentials = loginSchema.safeParse(request.body);
    if (!parsedCredentials.success) {
      return reply.code(400).send({
        code: "EXPERT_LOGIN_INPUT_INVALID",
        message: "请输入手机号和密码"
      });
    }
    const credentials = parsedCredentials.data;
    const memberResult = await memberClient.authenticate({
      role: "expert",
      mobile: credentials.mobile,
      password: credentials.password
    });
    const blocked = memberResultError(memberResult);
    if (blocked) {
      return reply.code(blocked.status).send(blocked.body);
    }
    const session = repository.createSession({
      role: "expert",
      token: `expert-session-${randomUUID()}`,
      expert: profileFromMember(memberResult.data!),
      memberStatus: memberResult.data!.status,
      memberRoleType: memberResult.data!.roleType,
      mobile: memberResult.data!.mobile
    });
    await repository.saveSession(session);
    return { ...session, expiresIn: 7200 };
  });

  app.get("/api/auth/me", { preHandler: expertSessionGuard }, async (request) => {
    const session = requireRequestSession(request);
    return { id: session.id, role: session.role, expert: session.expert };
  });

  app.get("/api/workbench", { preHandler: expertSessionGuard }, async (request) => {
    const session = requireRequestSession(request);
    await repository.expireAppointmentCandidates();
    const doctorScheduledCases = await doctorClient.listCases("scheduled");
    for (const caseItem of doctorScheduledCases) {
      if (caseItem.invitedExpertId === session.expert.id) {
        await repository.upsertCase(caseItem);
      }
    }
    await refreshAdminOnboardingStatus(repository, adminClient, session);
    const summary = isAvailableForConsultation(session.expert)
      ? summarizeWorkbench(repository.cases.filter((item) => item.invitedExpertId === session.expert.id))
      : {
          pendingInvites: [],
          scheduledAppointments: [],
          todoCounts: { pendingReview: 0, scheduled: 0, pendingOpinion: 0, needsMoreInfo: 0 }
        };
    await repository.saveWorkbenchState(summary);

    return {
      expert: session.expert,
      onboardingRequired: !isAvailableForConsultation(session.expert),
      ...summary
    };
  });

  app.post("/api/internal/invitations", async (request, reply) => {
    const internalRequest = validateInternalRequest(request.headers, internalServiceToken);
    if (!internalRequest.ok) {
      return reply.code(internalRequest.status).send(internalRequest.body);
    }

    const delivery = invitationDeliverySchema.parse(request.body) as ExpertInvitationDelivery;
    if (!repository.sessions.some((session) => session.expert.id === delivery.expertId)) {
      return reply.code(409).send({
        code: "EXPERT_ID_MISMATCH",
        message: "Invitation expertId does not match an active expert session"
      });
    }

    const existingReceipt = repository.invitationReceipts.find(
      (item) => item.idempotencyKey === internalRequest.idempotencyKey && item.invitationId === delivery.invitationId
    );

    if (existingReceipt) {
      return reply.code(200).send({
        queueItemId: existingReceipt.queueItemId,
        caseId: existingReceipt.caseId,
        status: "duplicate"
      } satisfies ExpertInvitationReceipt);
    }

    const receipt: ExpertInvitationReceipt & { idempotencyKey: string; invitationId: string } = {
      queueItemId: `queue-${delivery.invitationId}`,
      caseId: delivery.caseId,
      status: "queued",
      idempotencyKey: internalRequest.idempotencyKey,
      invitationId: delivery.invitationId
    };

    await repository.recordInvitationReceipt(receipt);

    await repository.upsertCase(createCaseFromInvitationDelivery(delivery), {
      invitationId: delivery.invitationId,
      queueItemId: receipt.queueItemId
    });

    return reply.code(201).send({
      queueItemId: receipt.queueItemId,
      caseId: receipt.caseId,
      status: receipt.status
    } satisfies ExpertInvitationReceipt);
  });

  app.get("/api/expert-invitations/:code", async (request, reply) => {
    const { code } = z.object({ code: z.string() }).parse(request.params);
    const invitation = repository.invitations.find((item) => item.inviteCode === code);

    if (!invitation) {
      return reply.code(404).send({ message: "Invitation not found" });
    }

    return invitation;
  });

  app.post("/api/expert-invitations/:code/claim", async (request, reply) => {
    reply.header("deprecation", "true");
    const { code } = z.object({ code: z.string() }).parse(request.params);
    const idempotencyKey = getHeader(request.headers, "x-idempotency-key") ?? createActionId(code, "accept");
    const adminResult = await adminClient.claimInvitation(code, repository.session.expert.id, idempotencyKey);

    if (!adminResult.ok || !adminResult.data) {
      return reply.code(adminResult.status).send(adminErrorBody("ADMIN_INVITATION_CLAIM_FAILED", adminResult));
    }

    const { invitation, expert } = adminResult.data;
    await repository.upsertInvitation(invitation);
    repository.session.expert = {
      ...repository.session.expert,
      ...expert
    };
    await repository.saveSession();

    return {
      invitation,
      expert: repository.session.expert
    };
  });

  app.post("/api/experts/:id/profile", { preHandler: expertSessionGuard }, async (request, reply) => {
    reply.header("deprecation", "true");
    const session = requireRequestSession(request);
    const { id } = z.object({ id: z.string() }).parse(request.params);
    if (id !== session.expert.id) {
      return reply.code(404).send({ message: "Expert not found" });
    }

    const parsedProfile = profileSchema.safeParse(request.body);
    if (!parsedProfile.success) {
      return reply.code(400).send({ code: "EXPERT_ONBOARDING_INPUT_INVALID", message: "资料完整且必须同意接诊" });
    }
    const body = parsedProfile.data;
    const idempotencyKey = getHeader(request.headers, "x-idempotency-key") ?? createActionId(id, "submit_opinion");
    const adminResult = await adminClient.submitOnboardingProfile(
      id,
      {
        name: session.expert.name,
        mobileMasked: session.expert.mobileMasked,
        ...body
      },
      idempotencyKey
    );

    if (!adminResult.ok || !adminResult.data) {
      return reply.code(adminResult.status).send(adminErrorBody("ADMIN_PROFILE_SYNC_FAILED", adminResult));
    }

    session.expert = {
      ...session.expert,
      ...body,
      ...adminResult.data
    };
    await repository.upsertOnboardingDraft({
      expertId: id,
      profile: body,
      status: session.expert.status,
      idempotencyKey
    });
    await repository.saveSession(session);

    return session.expert;
  });

  app.get("/api/cases", { preHandler: expertSessionGuard }, async (request) => {
    const session = requireRequestSession(request);
    await repository.expireAppointmentCandidates();
    const query = z.object({ status: z.string().optional() }).parse(request.query);
    if (!query.status || query.status === "scheduled") {
      const doctorCases = await doctorClient.listCases(query.status);
      for (const caseItem of doctorCases) {
        if (caseItem.invitedExpertId === session.expert.id) {
          await repository.upsertCase(caseItem);
        }
      }
    }
    const items = repository.cases.filter(
      (item) => item.invitedExpertId === session.expert.id && (!query.status || item.status === query.status)
    );

    return { items };
  });

  app.get("/api/cases/:id", { preHandler: expertSessionGuard }, async (request, reply) => {
    const session = requireRequestSession(request);
    await repository.expireAppointmentCandidates();
    const { id } = z.object({ id: z.string() }).parse(request.params);
    const controlledCase = await doctorClient.getCase(id);
    const caseItem = controlledCase ?? findCase(repository, request.params);
    if (!caseItem) {
      return reply.code(404).send({ message: "Case not found" });
    }

    if (caseItem.invitedExpertId !== session.expert.id) {
      return reply.code(404).send({ message: "Case not found" });
    }

    if (controlledCase) {
      await repository.upsertCase(controlledCase);
    }

    return caseItem;
  });

  app.post("/api/cases/:id/request-more-info", { preHandler: [expertSessionGuard, activeExpertGuard] }, async (request, reply) => {
    const action: ExpertAction = {
      type: "request_more_info",
      note: z.object({ note: z.string().min(1) }).parse(request.body).note
    };
    const result = await commitExpertAction(repository, doctorClient, requireRequestSession(request), request.params, action, request.headers);

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    if (!result.ok) {
      return reply.code(result.status).send(result.body);
    }

    return result.caseItem;
  });

  app.post("/api/cases/:id/accept", { preHandler: [expertSessionGuard, activeExpertGuard] }, async (request, reply) => {
    const result = await commitExpertAction(
      repository,
      doctorClient,
      requireRequestSession(request),
      request.params,
      {
        type: "accept"
      },
      request.headers
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    if (!result.ok) {
      return reply.code(result.status).send(result.body);
    }

    return result.caseItem;
  });

  app.post("/api/cases/:id/decline", { preHandler: [expertSessionGuard, activeExpertGuard] }, async (request, reply) => {
    const action: ExpertAction = {
      type: "decline",
      reason: z.object({ reason: z.string().min(1) }).parse(request.body).reason
    };
    const result = await commitExpertAction(repository, doctorClient, requireRequestSession(request), request.params, action, request.headers);

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    if (!result.ok) {
      return reply.code(result.status).send(result.body);
    }

    return result.caseItem;
  });

  app.post("/api/cases/:id/appointment-candidates", { preHandler: [expertSessionGuard, activeExpertGuard] }, async (request, reply) => {
    const session = requireRequestSession(request);
    const parsedBody = appointmentCandidatesSchema.safeParse(request.body);
    if (!parsedBody.success) {
      return reply.code(400).send({
        code: "APPOINTMENT_CANDIDATE_TIME_INVALID",
        message: "候选时段必须使用 RFC3339 时间"
      });
    }

    const { id } = z.object({ id: z.string() }).parse(request.params);
    const index = repository.cases.findIndex((item) => item.id === id);
    if (index === -1) {
      return reply.code(404).send({ message: "Case not found" });
    }
    const idempotencyKey = getHeader(request.headers, "x-idempotency-key");
    if (!idempotencyKey) {
      return reply.code(400).send({
        code: "IDEMPOTENCY_KEY_REQUIRED",
        message: "X-Idempotency-Key is required for appointment candidate submission"
      });
    }
    await repository.expireAppointmentCandidates();
    const current = repository.cases[index]!;
    if (current.invitedExpertId && current.invitedExpertId !== session.expert.id) {
      return reply.code(409).send({
        code: "EXPERT_ID_MISMATCH",
        message: "Case expertId does not match the current expert session"
      });
    }

    const replay = repository.actionReceipts.find(
      (receipt) =>
        receipt.caseId === current.id &&
        receipt.actionType === "offer_appointment_candidates" &&
        receipt.idempotencyKey === idempotencyKey &&
        receipt.expertId === session.expert.id
    );
    if (replay) {
      const previous = replay.doctorResult as { case?: ConsultationCase };
      return {
        ...(previous.case ?? current),
        doctorResult: { ...previous, duplicate: true }
      };
    }

    if (current.status !== "expert_accepted") {
      return reply.code(409).send({
        code: "EXPERT_ACTION_INVALID",
        message: "Only accepted cases can offer appointment candidates"
      });
    }

    const existingOffer = repository.appointmentCandidateOffers.find(
      (item) =>
        item.caseId === current.id && item.expertId === session.expert.id && item.idempotencyKey === idempotencyKey
    );
    let candidates: AppointmentCandidate[];
    if (existingOffer) {
      candidates = repository.appointmentCandidates.filter((item) => existingOffer.candidateIds.includes(item.id));
    } else {
      let normalized: AppointmentCandidateInput[];
      try {
        const candidateInputs = parsedBody.data.candidates ?? parsedBody.data.appointmentCandidates ?? [];
        normalized = validateAppointmentCandidateInputs(
          candidateInputs,
          repository.appointmentCandidates,
          session.expert.id
        );
      } catch (error) {
        if (error instanceof ExpertWorkflowError) {
          const status = error.code === "APPOINTMENT_CANDIDATE_COUNT_INVALID" || error.code === "APPOINTMENT_CANDIDATE_TIME_INVALID" ? 400 : 409;
          return reply.code(status).send({ code: error.code, message: error.message });
        }
        throw error;
      }

      candidates = normalized.map((candidate, candidateIndex) => ({
        id: `candidate-${idempotencyKey}-${candidateIndex + 1}`,
        caseId: current.id,
        expertId: session.expert.id,
        ...candidate,
        status: "held",
        createdAt: new Date().toISOString()
      }));
    }
    const offer = await repository.createAppointmentCandidateOffer({
      caseId: current.id,
      expertId: session.expert.id,
      idempotencyKey,
      candidates
    });

    let nextCase: ConsultationCase;
    try {
      nextCase = applyExpertAction(current, { type: "offer_appointment_candidates", candidates: offer.candidates });
    } catch (error) {
      return reply.code(409).send({
        code: "EXPERT_ACTION_INVALID",
        message: error instanceof Error ? error.message : "Expert action is invalid"
      });
    }

    const callback = createExpertActionCallback(current, { type: "offer_appointment_candidates", candidates: offer.candidates }, idempotencyKey);
    const doctorResult = await doctorClient.sendExpertAction(current.id, callback, idempotencyKey);
    if (!doctorResult.ok) {
      const callbackError = doctorCallbackError({ type: "offer_appointment_candidates", candidates: offer.candidates }, doctorResult);
      return reply.code(callbackError.status).send(callbackError.body);
    }

    const storedCase = {
      ...(doctorResult.case ?? nextCase),
      appointmentCandidates: offer.candidates
    };
    repository.cases[index] = storedCase;
    await repository.upsertCase(storedCase);
    const doctorCallbackResponse = {
      case: storedCase,
      timelineItem: doctorResult.timelineItem ?? storedCase.timeline[storedCase.timeline.length - 1],
      duplicate: doctorResult.duplicate ?? offer.duplicate
    };
    await repository.recordActionReceipt({
      actionId: idempotencyKey,
      idempotencyKey,
      caseId: storedCase.id,
      actionType: "offer_appointment_candidates",
      expertId: session.expert.id,
      status: "accepted",
      doctorResult: doctorCallbackResponse
    });

    return {
      ...storedCase,
      doctorResult: doctorCallbackResponse
    };
  });

  app.post("/api/internal/appointment-candidates/:candidateId/book", async (request, reply) => {
    const internalRequest = validateInternalRequest(request.headers, internalServiceToken);
    if (!internalRequest.ok) {
      return reply.code(internalRequest.status).send(internalRequest.body);
    }
    const { candidateId } = z.object({ candidateId: z.string().min(1) }).parse(request.params);
    const body = candidateBookSchema.parse(request.body);
    const result = await repository.bookAppointmentCandidate({ candidateId, ...body, idempotencyKey: internalRequest.idempotencyKey });
    if (!result.ok) {
      return reply.code(409).send({ code: result.code, message: result.message });
    }
    const caseItem = repository.cases.find((item) => item.id === body.caseId);
    if (caseItem) {
      await repository.upsertCase({
        ...caseItem,
        status: "scheduled",
        appointment: {
          id: `appointment-${body.selectionId}`,
          candidateId: result.candidate.id,
          scheduledAt: result.candidate.startsAt,
          endsAt: result.candidate.endsAt,
          confirmedByDoctorId: body.doctorId
        }
      });
    }
    return { candidate: result.candidate, duplicate: result.duplicate };
  });

  app.post("/api/internal/appointment-candidates/:candidateId/release", async (request, reply) => {
    const internalRequest = validateInternalRequest(request.headers, internalServiceToken);
    if (!internalRequest.ok) {
      return reply.code(internalRequest.status).send(internalRequest.body);
    }
    const { candidateId } = z.object({ candidateId: z.string().min(1) }).parse(request.params);
    const body = candidateReleaseSchema.parse(request.body);
    const result = await repository.releaseAppointmentCandidate({ candidateId, ...body, idempotencyKey: internalRequest.idempotencyKey });
    if (!result.ok) {
      return reply.code(409).send({ code: result.code, message: result.message });
    }
    const caseIndex = repository.cases.findIndex((item) => item.id === body.caseId);
    const caseItem = repository.cases[caseIndex];
    if (caseItem?.appointment?.candidateId === result.candidate.id) {
      const restoredCase: ConsultationCase = {
        ...caseItem,
        status: "expert_accepted",
        timeline: [
          ...caseItem.timeline,
          {
            id: `tl-${caseItem.id}-${caseItem.timeline.length + 1}`,
            status: "expert_accepted",
            label: "医生端已释放已锁定候选时段，等待专家重新提供候选时段",
            actorRole: "doctor",
            actorName: "医生端",
            at: new Date().toISOString()
          }
        ]
      };
      delete restoredCase.appointment;
      repository.cases[caseIndex] = restoredCase;
      await repository.upsertCase(restoredCase);
    }
    return { candidate: result.candidate, duplicate: result.duplicate };
  });

  app.post("/api/cases/:id/expert-opinion", { preHandler: [expertSessionGuard, activeExpertGuard] }, async (request, reply) => {
    const opinion = opinionSchema.parse(request.body);
    const result = await commitExpertAction(
      repository,
      doctorClient,
      requireRequestSession(request),
      request.params,
      {
        type: "submit_opinion",
        opinion
      },
      request.headers
    );

    if (!result) {
      return reply.code(404).send({ message: "Case not found" });
    }

    if (!result.ok) {
      return reply.code(result.status).send(result.body);
    }

    return result.caseItem;
  });

  return app;
}

async function refreshAdminOnboardingStatus(repository: ExpertRepository, adminClient: AdminClient, session: ExpertSession) {
  const adminResult = await adminClient.getOnboardingStatus(session.expert.id);
  if (!adminResult.ok || !adminResult.data) {
    return;
  }

  session.expert = {
    ...session.expert,
      status: adminResult.data.status,
    serviceStatus: adminResult.data.serviceStatus,
    ...(adminResult.data.availabilityConsent === undefined ? {} : { availabilityConsent: adminResult.data.availabilityConsent })
  };
  await repository.saveSession(session);
}

function adminErrorBody(code: string, result: AdminClientResult<unknown>) {
  return {
    code,
    message: "Admin API did not accept the expert onboarding request",
    upstreamStatus: result.status,
    upstreamCode: result.errorCode
  };
}

type InternalValidationResult =
  | { ok: true; idempotencyKey: string }
  | { ok: false; status: number; body: { code: string; message: string } };

function validateInternalRequest(headers: IncomingHttpHeaders, internalServiceToken: string | undefined): InternalValidationResult {
  if (!internalServiceToken) {
    return {
      ok: false,
      status: 503,
      body: {
        code: "INTERNAL_TOKEN_NOT_CONFIGURED",
        message: "Internal service token is not configured"
      }
    };
  }

  if (getHeader(headers, "x-internal-service-token") !== internalServiceToken) {
    return {
      ok: false,
      status: 401,
      body: {
        code: "INTERNAL_TOKEN_INVALID",
        message: "Internal service token is missing or invalid"
      }
    };
  }

  const idempotencyKey = getHeader(headers, "x-idempotency-key");
  if (!idempotencyKey) {
    return {
      ok: false,
      status: 400,
      body: {
        code: "IDEMPOTENCY_KEY_REQUIRED",
        message: "X-Idempotency-Key is required for internal writes"
      }
    };
  }

  return { ok: true, idempotencyKey };
}

function getHeader(headers: IncomingHttpHeaders, key: string): string | undefined {
  const value = headers[key.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

type ExpertSessionRequest = FastifyRequest & { expertSession?: ExpertSession };

function resolveRequestSession(
  repository: ExpertRepository,
  headers: IncomingHttpHeaders,
  requireSessionAuth: boolean
): ExpertSession | undefined {
  const authorization = getHeader(headers, "authorization");
  if (authorization?.startsWith("Bearer ")) {
    return repository.findSessionByToken(authorization.slice("Bearer ".length));
  }
  return requireSessionAuth ? undefined : repository.session;
}

function requireRequestSession(request: FastifyRequest): ExpertSession {
  const session = (request as ExpertSessionRequest).expertSession;
  if (!session) {
    throw new Error("expert session guard was not applied");
  }
  return session;
}

function memberResultError(result: MemberClientResult<ExpertMember>) {
  if (!result.ok || !result.data) {
    return {
      status: result.status === 503 ? 503 : result.status,
      body: {
        code: result.errorCode ?? "ADMIN_MEMBER_REJECTED",
        message: "运营端成员校验未通过"
      }
    };
  }
  if (result.data.roleType !== "expert") {
    return {
      status: 403,
      body: { code: "EXPERT_MEMBER_ROLE_MISMATCH", message: "当前成员不是专家身份" }
    };
  }
  if (result.data.status !== "active") {
    return {
      status: 403,
      body: { code: "EXPERT_MEMBER_INACTIVE", message: "当前专家成员已停用，不能办理新业务" }
    };
  }
  return undefined;
}

function profileFromMember(member: ExpertMember): ExpertProfile {
  const serviceStatus = member.serviceStatus ?? (member.onboardingStatus && member.onboardingStatus !== "active" ? "offline" : "available");
  return {
    id: member.memberId,
    name: member.name,
    mobileMasked: maskMobile(member.mobile),
    hospital: member.hospital,
    department: member.department,
    title: member.title,
    specialties: member.specialties ?? [],
    status: member.onboardingStatus ?? "active",
    availableSlots: member.availableSlots ?? [],
    serviceStatus,
    ...(member.availabilityConsent === undefined ? {} : { availabilityConsent: member.availabilityConsent })
  };
}

function isAvailableForConsultation(expert: ExpertProfile) {
  return expert.serviceStatus === "available" && (expert.availabilityConsent !== false);
}

function maskMobile(mobile: string) {
  return mobile.length >= 7 ? `${mobile.slice(0, 3)}****${mobile.slice(-4)}` : mobile;
}

function createCaseFromInvitationDelivery(delivery: ExpertInvitationDelivery): ConsultationCase {
  return {
    id: delivery.caseId,
    caseNo: delivery.caseNo,
    status: "expert_invited",
    priority: delivery.priority,
    patient: delivery.patient,
    localDoctorId: "doctor-service",
    localOrgName: "医生端受控会诊",
    department: "待同步科室",
    chiefComplaint: delivery.chiefComplaint,
    consultationPurpose: delivery.consultationPurpose,
    invitedExpertId: delivery.expertId,
    attachments: delivery.attachments,
    requiredAttachmentTypes: ["consultation_consent"],
    timeline: [
      {
        id: `tl-${delivery.invitationId}-1`,
        status: "expert_invited",
        label: "医生已发送专家邀约",
        actorRole: "doctor",
        actorName: "医生端",
        at: delivery.invitedAt
      }
    ]
  };
}

async function commitExpertAction(
  repository: ExpertRepository,
  doctorClient: DoctorClient,
  session: ExpertSession,
  params: unknown,
  action: ExpertAction,
  headers: IncomingHttpHeaders
) {
  const { id } = z.object({ id: z.string() }).parse(params);
  const index = repository.cases.findIndex((item) => item.id === id);

  if (index === -1) {
    return undefined;
  }

  let current = repository.cases[index];
  if (!current) {
    return undefined;
  }

  if (current.invitedExpertId && current.invitedExpertId !== session.expert.id) {
    return {
      ok: false as const,
      status: 409,
      body: {
        code: "EXPERT_ID_MISMATCH",
        message: "Case expertId does not match the current expert session"
      }
    };
  }

  const actionId = getHeader(headers, "x-idempotency-key") ?? createActionId(current.id, action.type);
  const replay = repository.actionReceipts.find(
    (receipt) =>
      receipt.caseId === current.id &&
      receipt.actionType === action.type &&
      receipt.idempotencyKey === actionId &&
      receipt.expertId === session.expert.id
  );
  if (replay) {
    const previousResult = replay.doctorResult as {
      case?: ConsultationCase;
      timelineItem?: unknown;
      duplicate?: boolean;
    };
    const storedCase = previousResult.case ?? current;
    return {
      ok: true as const,
      caseItem: {
        ...storedCase,
        doctorResult: {
          ...previousResult,
          case: storedCase,
          duplicate: true
        }
      }
    };
  }

  let nextCase: ConsultationCase;
  try {
    nextCase = applyExpertAction(current, action);
  } catch (error) {
    if (error instanceof ExpertWorkflowError) {
      return {
        ok: false as const,
        status: error.code === "APPOINTMENT_TIME_INVALID" ? 400 : 409,
        body: {
          code: error.code,
          message: error.message
        }
      };
    }

    return {
      ok: false as const,
      status: 409,
      body: {
        code: "EXPERT_ACTION_INVALID",
        message: error instanceof Error ? error.message : "Expert action is invalid"
      }
    };
  }

  const callback = createExpertActionCallback(current, action, actionId);
  const doctorResult = await doctorClient.sendExpertAction(current.id, callback, actionId);

  if (!doctorResult.ok) {
    return doctorCallbackError(action, doctorResult);
  }

  const storedCase = doctorResult.case ?? nextCase;
  repository.cases[index] = storedCase;
  const doctorCallbackResponse = {
    case: storedCase,
    timelineItem: doctorResult.timelineItem ?? storedCase.timeline[storedCase.timeline.length - 1],
    duplicate: doctorResult.duplicate ?? false
  };
  await repository.upsertCase(storedCase);
  await repository.recordActionReceipt({
    actionId,
    idempotencyKey: actionId,
    caseId: storedCase.id,
    actionType: action.type,
    expertId: session.expert.id,
    status: "accepted",
    doctorResult: doctorCallbackResponse
  });

  return {
    ok: true as const,
    caseItem: {
      ...storedCase,
      doctorResult: doctorCallbackResponse
    }
  };
}

function isDoctorCallbackUnavailable(doctorResult: { status: number; errorCode?: string | undefined }) {
  return (
    doctorResult.status === 503 ||
    doctorResult.errorCode === "DOCTOR_API_CONFIG_MISSING" ||
    doctorResult.errorCode === "DOCTOR_API_UNAVAILABLE"
  );
}

function doctorCallbackError(action: ExpertAction, doctorResult: {
  status: number;
  errorCode?: string | undefined;
  errorMessage?: string | undefined;
}) {
  const unavailable = isDoctorCallbackUnavailable(doctorResult);
  if (unavailable) {
    return {
      ok: false as const,
      status: 503,
      body: {
        code: "DOCTOR_CALLBACK_UNAVAILABLE",
        message: "Doctor API is not configured or unavailable",
        upstreamStatus: doctorResult.status,
        upstreamCode: doctorResult.errorCode
      }
    };
  }

  if (doctorResult.status === 400 || doctorResult.status === 409) {
    return {
      ok: false as const,
      status: doctorResult.status,
      body: {
        code: doctorResult.errorCode ?? "DOCTOR_CALLBACK_REJECTED",
        message: doctorResult.errorMessage ?? "Doctor API did not accept the expert action",
        upstreamStatus: doctorResult.status,
        upstreamCode: doctorResult.errorCode
      }
    };
  }

  return {
    ok: false as const,
    status: 502,
    body: {
      code: "DOCTOR_CALLBACK_FAILED",
      message: "Doctor API did not accept the expert action",
      upstreamStatus: doctorResult.status,
      upstreamCode: doctorResult.errorCode
    }
  };
}

function createActionId(caseId: string, actionType: ExpertAction["type"]) {
  return `expert-${caseId}-${actionType}-${Date.now()}`;
}

function createExpertActionCallback(
  caseItem: ConsultationCase,
  action: ExpertAction,
  actionId: string
): ExpertActionCallback {
  const base = {
    actionId,
    expertId: caseItem.invitedExpertId ?? "expert-unknown",
    type: action.type,
    occurredAt: new Date().toISOString()
  };

  if (action.type === "request_more_info") {
    return { ...base, note: action.note };
  }

  if (action.type === "decline") {
    return { ...base, reason: action.reason };
  }

  if (action.type === "offer_appointment_candidates") {
    return {
      ...base,
      appointmentCandidates: action.candidates
    };
  }

  if (action.type === "submit_opinion") {
    return { ...base, opinion: action.opinion };
  }

  return base;
}

function findCase(repository: ExpertRepository, params: unknown) {
  const { id } = z.object({ id: z.string() }).parse(params);
  return repository.cases.find((item) => item.id === id);
}
