import { PrismaClient } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import type { AppointmentCandidate, ConsultationCase, ExpertInvitation, ExpertInvitationReceipt, ExpertSession } from "../domain/contracts.js";
import type { WorkbenchSummary } from "../domain/workflow.js";
import {
  createRepository,
  type AppointmentCandidateMutationResult,
  type ExpertActionReceiptRecord,
  type ExpertRepository,
  type OnboardingDraftRecord
} from "./memory.js";

export async function createPrismaRepository(prisma = new PrismaClient()): Promise<ExpertRepository> {
  await seedIfEmpty(prisma);

  const seed = createRepository({ seedCases: [] });
  const sessions = await prisma.expertSession.findMany({ orderBy: { updatedAt: "desc" } });
  const invitations = await prisma.expertInvitation.findMany({ orderBy: { createdAt: "asc" } });
  const cases = await prisma.invitationQueueItem.findMany({ orderBy: { createdAt: "asc" } });
  const invitationReceipts = await prisma.invitationReceipt.findMany({ orderBy: { createdAt: "asc" } });
  const onboardingDrafts = await prisma.onboardingDraft.findMany({ orderBy: { updatedAt: "asc" } });
  const actionReceipts = await prisma.expertActionReceipt.findMany({ orderBy: { createdAt: "asc" } });
  const workbenchState = await prisma.workbenchState.findUnique({ where: { expertId: seed.session.expert.id } });
  const appointmentCandidates = await prisma.appointmentCandidate.findMany({ orderBy: { createdAt: "asc" } });
  const appointmentCandidateOffers = await prisma.appointmentCandidateOffer.findMany({ orderBy: { createdAt: "asc" } });
  const appointmentCandidateOperations = await prisma.appointmentCandidateOperation.findMany({ orderBy: { createdAt: "asc" } });

  const repository = createRepository({ seedCases: cases.map((item) => item.caseJson as unknown as ConsultationCase) });
  repository.sessions = sessions.map((session) => ({
    id: session.id,
    role: "expert",
    token: session.token,
    expert: session.expertJson as unknown as ExpertRepository["session"]["expert"],
    ...(session.memberStatus ? { memberStatus: session.memberStatus as "active" | "inactive" | "left" | "paused" } : {}),
    ...(session.memberRoleType ? { memberRoleType: session.memberRoleType } : {}),
    ...(session.mobile ? { mobile: session.mobile } : {})
  }));
  if (repository.sessions[0]) {
    repository.session = repository.sessions[0];
  } else {
    repository.sessions = [repository.session];
  }
  repository.invitations = invitations.map((item) => {
    const payload = item.payloadJson as Partial<ExpertInvitation> | null;
    return {
      id: item.id,
      inviteCode: item.inviteCode,
      expertId: payload?.expertId ?? repository.session.expert.id,
      expertName: item.expertName,
      mobileMasked: item.mobileMasked,
      source: item.source,
      status: item.status as ExpertInvitation["status"],
      expiresAt: item.expiresAt.toISOString()
    };
  });
  repository.invitationReceipts = invitationReceipts.map((item) => ({
    queueItemId: item.queueItemId,
    caseId: item.caseId,
    status: item.status as ExpertInvitationReceipt["status"],
    idempotencyKey: item.idempotencyKey,
    invitationId: item.invitationId
  }));
  repository.onboardingDrafts = onboardingDrafts.map((item) => ({
    expertId: item.expertId,
    profile: item.profileJson as unknown as OnboardingDraftRecord["profile"],
    status: item.status as OnboardingDraftRecord["status"],
    updatedAt: item.updatedAt.toISOString()
  }));
  repository.actionReceipts = actionReceipts.map((item) => ({
    actionId: item.actionId,
    idempotencyKey: item.idempotencyKey ?? undefined,
    caseId: item.caseId,
    actionType: item.actionType as ExpertActionReceiptRecord["actionType"],
    expertId: item.expertId,
    status: item.status as ExpertActionReceiptRecord["status"],
    doctorResult: item.doctorResponseJson,
    createdAt: item.createdAt.toISOString()
  }));
  repository.appointmentCandidates = appointmentCandidates.map(fromPrismaCandidate);
  repository.appointmentCandidateOffers = appointmentCandidateOffers.map((item) => ({
    caseId: item.caseId,
    expertId: item.expertId,
    idempotencyKey: item.idempotencyKey,
    candidateIds: item.candidateIds as string[],
    createdAt: item.createdAt.toISOString()
  }));
  repository.appointmentCandidateOperations = appointmentCandidateOperations.map((item) => ({
    candidateId: item.candidateId,
    operation: item.operation as "book" | "release",
    idempotencyKey: item.idempotencyKey,
    caseId: item.caseId,
    doctorId: item.doctorId,
    requestId: item.requestId,
    createdAt: item.createdAt.toISOString()
  }));
  syncCandidateSnapshots(repository);
  if (workbenchState) {
    repository.workbenchState = {
      expertId: workbenchState.expertId,
      summary: workbenchState.summaryJson as unknown as WorkbenchSummary,
      updatedAt: workbenchState.updatedAt.toISOString()
    };
  }

  repository.saveSession = async (session = repository.session) => {
    await prisma.expertSession.upsert(buildExpertSessionUpsert(session));
  };

  repository.upsertInvitation = async (invitation) => {
    upsertLocalInvitation(repository, invitation);
    await prisma.expertInvitation.upsert({
      where: { id: invitation.id },
      update: {
        inviteCode: invitation.inviteCode,
        expertName: invitation.expertName,
        mobileMasked: invitation.mobileMasked,
        source: invitation.source,
        status: invitation.status,
        expiresAt: new Date(invitation.expiresAt),
        payloadJson: toJson(invitation)
      },
      create: {
        id: invitation.id,
        inviteCode: invitation.inviteCode,
        expertName: invitation.expertName,
        mobileMasked: invitation.mobileMasked,
        source: invitation.source,
        status: invitation.status,
        expiresAt: new Date(invitation.expiresAt),
        payloadJson: toJson(invitation)
      }
    });
  };

  repository.upsertOnboardingDraft = async (draft) => {
    const record: OnboardingDraftRecord = {
      ...draft,
      updatedAt: new Date().toISOString()
    };
    upsertLocalOnboardingDraft(repository, record);
    await prisma.onboardingDraft.upsert({
      where: { expertId: draft.expertId },
      update: {
        profileJson: toJson(draft.profile),
        status: draft.status
      },
      create: {
        expertId: draft.expertId,
        profileJson: toJson(draft.profile),
        status: draft.status
      }
    });
  };

  repository.upsertCase = async (caseItem, meta = {}) => {
    upsertLocalCase(repository, caseItem);
    const existing = await prisma.invitationQueueItem.findUnique({ where: { caseId: caseItem.id } });
    await prisma.invitationQueueItem.upsert({
      where: { caseId: caseItem.id },
      update: {
        invitationId: meta.invitationId ?? existing?.invitationId ?? caseItem.id,
        expertId: caseItem.invitedExpertId ?? repository.session.expert.id,
        status: caseItem.status,
        priority: caseItem.priority,
        caseJson: toJson(caseItem)
      },
      create: {
        id: meta.queueItemId ?? `queue-${caseItem.id}`,
        caseId: caseItem.id,
        invitationId: meta.invitationId ?? caseItem.id,
        expertId: caseItem.invitedExpertId ?? repository.session.expert.id,
        status: caseItem.status,
        priority: caseItem.priority,
        caseJson: toJson(caseItem)
      }
    });
  };

  repository.recordInvitationReceipt = async (receipt) => {
    upsertLocalInvitationReceipt(repository, receipt);
    await prisma.invitationReceipt.upsert({
      where: {
        idempotencyKey_invitationId: {
          idempotencyKey: receipt.idempotencyKey,
          invitationId: receipt.invitationId
        }
      },
      update: {
        queueItemId: receipt.queueItemId,
        caseId: receipt.caseId,
        status: receipt.status
      },
      create: {
        idempotencyKey: receipt.idempotencyKey,
        invitationId: receipt.invitationId,
        queueItemId: receipt.queueItemId,
        caseId: receipt.caseId,
        status: receipt.status
      }
    });
  };

  repository.recordActionReceipt = async (receipt) => {
    const record: ExpertActionReceiptRecord = {
      ...receipt,
      createdAt: new Date().toISOString()
    };
    upsertLocalActionReceipt(repository, record);
    await prisma.expertActionReceipt.upsert({
      where: { actionId: receipt.actionId },
      update: {
        idempotencyKey: receipt.idempotencyKey ?? null,
        caseId: receipt.caseId,
        actionType: receipt.actionType,
        expertId: receipt.expertId,
        status: receipt.status,
        doctorResponseJson: toJson(receipt.doctorResult)
      },
      create: {
        actionId: receipt.actionId,
        idempotencyKey: receipt.idempotencyKey ?? null,
        caseId: receipt.caseId,
        actionType: receipt.actionType,
        expertId: receipt.expertId,
        status: receipt.status,
        doctorResponseJson: toJson(receipt.doctorResult)
      }
    });
  };

  repository.saveWorkbenchState = async (summary) => {
    repository.workbenchState = {
      expertId: repository.session.expert.id,
      summary,
      updatedAt: new Date().toISOString()
    };
    await prisma.workbenchState.upsert({
      where: { expertId: repository.session.expert.id },
      update: { summaryJson: toJson(summary) },
      create: {
        expertId: repository.session.expert.id,
        summaryJson: toJson(summary)
      }
    });
  };

  repository.expireAppointmentCandidates = async (now = new Date()) => {
    await prisma.appointmentCandidate.updateMany({
      where: { status: "held", holdExpiresAt: { lte: now } },
      data: { status: "expired" }
    });
    await reloadCandidateState(prisma, repository);
  };

  repository.createAppointmentCandidateOffer = async (input) => {
    const result = await prisma.$transaction(async (tx) => {
      await tx.appointmentCandidate.updateMany({
        where: { status: "held", holdExpiresAt: { lte: new Date() } },
        data: { status: "expired" }
      });
      const existing = await tx.appointmentCandidateOffer.findUnique({
        where: {
          caseId_expertId_idempotencyKey: {
            caseId: input.caseId,
            expertId: input.expertId,
            idempotencyKey: input.idempotencyKey
          }
        }
      });
      if (existing) {
        const candidates = await tx.appointmentCandidate.findMany({ where: { id: { in: existing.candidateIds as string[] } } });
        return { candidates: candidates.map(fromPrismaCandidate), duplicate: true };
      }

      await tx.appointmentCandidate.createMany({
        data: input.candidates.map((candidate) => ({
          id: candidate.id,
          caseId: candidate.caseId,
          expertId: candidate.expertId,
          startsAt: new Date(candidate.startsAt),
          endsAt: new Date(candidate.endsAt),
          status: candidate.status,
          holdExpiresAt: new Date(candidate.holdExpiresAt),
          createdAt: new Date(candidate.createdAt)
        }))
      });
      await tx.appointmentCandidateOffer.create({
        data: {
          caseId: input.caseId,
          expertId: input.expertId,
          idempotencyKey: input.idempotencyKey,
          candidateIds: toJson(input.candidates.map((candidate) => candidate.id))
        }
      });
      return { candidates: input.candidates, duplicate: false };
    });
    await reloadCandidateState(prisma, repository);
    return result;
  };

  repository.bookAppointmentCandidate = async (input) => {
    const result = await prisma.$transaction(async (tx): Promise<AppointmentCandidateMutationResult> => {
      const now = new Date();
      await tx.appointmentCandidate.updateMany({
        where: { status: "held", holdExpiresAt: { lte: now } },
        data: { status: "expired" }
      });
      const candidate = await tx.appointmentCandidate.findUnique({ where: { id: input.candidateId } });
      if (!candidate) return unavailableCandidate();
      if (candidate.caseId !== input.caseId) return caseMismatchCandidate();

      const replay = await tx.appointmentCandidateOperation.findUnique({
        where: {
          candidateId_operation_idempotencyKey: {
            candidateId: input.candidateId,
            operation: "book",
            idempotencyKey: input.idempotencyKey
          }
        }
      });
      if (replay) return { ok: true, candidate: fromPrismaCandidate(candidate), duplicate: true };
      if (candidate.status === "expired") return expiredCandidate();
      if (candidate.status !== "held") return unavailableCandidate();

      const changed = await tx.appointmentCandidate.updateMany({
        where: { id: candidate.id, caseId: input.caseId, status: "held", holdExpiresAt: { gt: now } },
        data: { status: "booked" }
      });
      if (changed.count !== 1) {
        const latest = await tx.appointmentCandidate.findUnique({ where: { id: candidate.id } });
        if (latest?.status === "expired") return expiredCandidate();
        return unavailableCandidate();
      }

      const booked = await tx.appointmentCandidate.findUniqueOrThrow({ where: { id: candidate.id } });
      await tx.appointmentCandidateOperation.create({
        data: {
          candidateId: input.candidateId,
          operation: "book",
          idempotencyKey: input.idempotencyKey,
          caseId: input.caseId,
          doctorId: input.doctorId,
          requestId: input.selectionId
        }
      });
      return { ok: true, candidate: fromPrismaCandidate(booked), duplicate: false };
    });
    await reloadCandidateState(prisma, repository);
    return result;
  };

  repository.releaseAppointmentCandidate = async (input) => {
    const result = await prisma.$transaction(async (tx): Promise<AppointmentCandidateMutationResult> => {
      const now = new Date();
      await tx.appointmentCandidate.updateMany({
        where: { status: "held", holdExpiresAt: { lte: now } },
        data: { status: "expired" }
      });
      const candidate = await tx.appointmentCandidate.findUnique({ where: { id: input.candidateId } });
      if (!candidate) return unavailableCandidate();
      if (candidate.caseId !== input.caseId) return caseMismatchCandidate();

      const replay = await tx.appointmentCandidateOperation.findUnique({
        where: {
          candidateId_operation_idempotencyKey: {
            candidateId: input.candidateId,
            operation: "release",
            idempotencyKey: input.idempotencyKey
          }
        }
      });
      if (replay) return { ok: true, candidate: fromPrismaCandidate(candidate), duplicate: true };
      if (!["held", "booked"].includes(candidate.status)) {
        return { ok: true, candidate: fromPrismaCandidate(candidate), duplicate: true };
      }

      const released = await tx.appointmentCandidate.update({ where: { id: candidate.id }, data: { status: "released" } });
      await tx.appointmentCandidateOperation.create({
        data: {
          candidateId: input.candidateId,
          operation: "release",
          idempotencyKey: input.idempotencyKey,
          caseId: input.caseId,
          doctorId: input.doctorId,
          requestId: input.releaseId
        }
      });
      return { ok: true, candidate: fromPrismaCandidate(released), duplicate: false };
    });
    await reloadCandidateState(prisma, repository);
    return result;
  };

  return repository;
}

export function buildExpertSessionUpsert(session: ExpertSession) {
  return {
    where: { expertId: session.expert.id },
    update: {
      role: session.role,
      token: session.token,
      expertJson: toJson(session.expert),
      memberStatus: session.memberStatus ?? null,
      memberRoleType: session.memberRoleType ?? null,
      mobile: session.mobile ?? null
    },
    create: {
      id: session.id,
      expertId: session.expert.id,
      role: session.role,
      token: session.token,
      expertJson: toJson(session.expert),
      memberStatus: session.memberStatus ?? null,
      memberRoleType: session.memberRoleType ?? null,
      mobile: session.mobile ?? null
    }
  };
}

async function reloadCandidateState(prisma: PrismaClient, repository: ExpertRepository) {
  const [candidates, offers, operations] = await Promise.all([
    prisma.appointmentCandidate.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.appointmentCandidateOffer.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.appointmentCandidateOperation.findMany({ orderBy: { createdAt: "asc" } })
  ]);
  repository.appointmentCandidates = candidates.map(fromPrismaCandidate);
  repository.appointmentCandidateOffers = offers.map((item) => ({
    caseId: item.caseId,
    expertId: item.expertId,
    idempotencyKey: item.idempotencyKey,
    candidateIds: item.candidateIds as string[],
    createdAt: item.createdAt.toISOString()
  }));
  repository.appointmentCandidateOperations = operations.map((item) => ({
    candidateId: item.candidateId,
    operation: item.operation as "book" | "release",
    idempotencyKey: item.idempotencyKey,
    caseId: item.caseId,
    doctorId: item.doctorId,
    requestId: item.requestId,
    createdAt: item.createdAt.toISOString()
  }));
  syncCandidateSnapshots(repository);
}

function fromPrismaCandidate(candidate: {
  id: string;
  caseId: string;
  expertId: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  holdExpiresAt: Date;
  createdAt: Date;
}): AppointmentCandidate {
  return {
    id: candidate.id,
    caseId: candidate.caseId,
    expertId: candidate.expertId,
    startsAt: candidate.startsAt.toISOString(),
    endsAt: candidate.endsAt.toISOString(),
    status: candidate.status as AppointmentCandidate["status"],
    holdExpiresAt: candidate.holdExpiresAt.toISOString(),
    createdAt: candidate.createdAt.toISOString()
  };
}

function syncCandidateSnapshots(repository: ExpertRepository) {
  repository.cases = repository.cases.map((caseItem) => {
    const candidates = repository.appointmentCandidates.filter((candidate) => candidate.caseId === caseItem.id);
    return candidates.length > 0 ? { ...caseItem, appointmentCandidates: candidates } : caseItem;
  });
}

function unavailableCandidate(): AppointmentCandidateMutationResult {
  return { ok: false, code: "APPOINTMENT_CANDIDATE_UNAVAILABLE", message: "候选时段已不可用，请刷新后重新选择" };
}

function expiredCandidate(): AppointmentCandidateMutationResult {
  return { ok: false, code: "APPOINTMENT_CANDIDATE_EXPIRED", message: "候选时段已过期，请刷新后重新选择" };
}

function caseMismatchCandidate(): AppointmentCandidateMutationResult {
  return { ok: false, code: "APPOINTMENT_CANDIDATE_CASE_MISMATCH", message: "候选时段不属于当前会诊单" };
}

async function seedIfEmpty(prisma: PrismaClient) {
  const existing = await prisma.expertSession.findFirst();
  if (existing) {
    return;
  }

  const seed = createRepository();
  await prisma.expertSession.create({
    data: {
      id: seed.session.id,
      expertId: seed.session.expert.id,
      role: seed.session.role,
      token: seed.session.token,
      expertJson: toJson(seed.session.expert)
    }
  });
  await prisma.expertInvitation.createMany({
    data: seed.invitations.map((invitation) => ({
      id: invitation.id,
      inviteCode: invitation.inviteCode,
      expertName: invitation.expertName,
      mobileMasked: invitation.mobileMasked,
      source: invitation.source,
      status: invitation.status,
      expiresAt: new Date(invitation.expiresAt),
      payloadJson: toJson(invitation)
    })),
    skipDuplicates: true
  });
  for (const caseItem of seed.cases) {
    await prisma.invitationQueueItem.create({
      data: {
        id: `queue-seed-${caseItem.id}`,
        caseId: caseItem.id,
        invitationId: `seed-${caseItem.id}`,
        expertId: caseItem.invitedExpertId ?? seed.session.expert.id,
        status: caseItem.status,
        priority: caseItem.priority,
        caseJson: toJson(caseItem)
      }
    });
  }
}

function toJson(value: unknown): Prisma.InputJsonValue {
  const serialized = JSON.stringify(value);
  return serialized === undefined
    ? ({} as Prisma.InputJsonValue)
    : (JSON.parse(serialized) as Prisma.InputJsonValue);
}

function upsertLocalInvitation(repository: ExpertRepository, invitation: ExpertInvitation) {
  const index = repository.invitations.findIndex((item) => item.id === invitation.id || item.inviteCode === invitation.inviteCode);
  if (index === -1) {
    repository.invitations.push(invitation);
  } else {
    repository.invitations[index] = invitation;
  }
}

function upsertLocalOnboardingDraft(repository: ExpertRepository, record: OnboardingDraftRecord) {
  const index = repository.onboardingDrafts.findIndex((item) => item.expertId === record.expertId);
  if (index === -1) {
    repository.onboardingDrafts.push(record);
  } else {
    repository.onboardingDrafts[index] = record;
  }
}

function upsertLocalCase(repository: ExpertRepository, caseItem: ConsultationCase) {
  const candidates = repository.appointmentCandidates.filter((candidate) => candidate.caseId === caseItem.id);
  const storedCase = candidates.length > 0 ? { ...caseItem, appointmentCandidates: candidates } : caseItem;
  const index = repository.cases.findIndex((item) => item.id === storedCase.id);
  if (index === -1) {
    repository.cases.push(storedCase);
  } else {
    repository.cases[index] = storedCase;
  }
}

function upsertLocalInvitationReceipt(
  repository: ExpertRepository,
  receipt: ExpertInvitationReceipt & { idempotencyKey: string; invitationId: string }
) {
  const index = repository.invitationReceipts.findIndex(
    (item) => item.idempotencyKey === receipt.idempotencyKey && item.invitationId === receipt.invitationId
  );
  if (index === -1) {
    repository.invitationReceipts.push(receipt);
  } else {
    repository.invitationReceipts[index] = receipt;
  }
}

function upsertLocalActionReceipt(repository: ExpertRepository, record: ExpertActionReceiptRecord) {
  const index = repository.actionReceipts.findIndex((item) => item.actionId === record.actionId);
  if (index === -1) {
    repository.actionReceipts.push(record);
  } else {
    repository.actionReceipts[index] = record;
  }
}
