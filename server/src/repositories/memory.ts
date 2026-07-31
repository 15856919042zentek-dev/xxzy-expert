import type {
  AppointmentCandidate,
  ConsultationCase,
  ExpertActionType,
  ExpertInvitation,
  ExpertInvitationReceipt,
  ExpertProfile,
  ExpertSession
} from "../domain/contracts.js";
import type { WorkbenchSummary } from "../domain/workflow.js";

export interface OnboardingDraftRecord {
  expertId: string;
  profile: Partial<ExpertProfile>;
  status: ExpertProfile["status"];
  idempotencyKey?: string | undefined;
  updatedAt: string;
}

export interface ExpertActionReceiptRecord {
  actionId: string;
  idempotencyKey?: string | undefined;
  caseId: string;
  actionType: ExpertActionType;
  expertId: string;
  status: "accepted";
  doctorResult: unknown;
  createdAt: string;
}

export interface WorkbenchStateRecord {
  expertId: string;
  summary: WorkbenchSummary;
  updatedAt: string;
}

export interface AppointmentCandidateOfferRecord {
  caseId: string;
  expertId: string;
  idempotencyKey: string;
  candidateIds: string[];
  createdAt: string;
}

export interface AppointmentCandidateOperationRecord {
  candidateId: string;
  operation: "book" | "release";
  idempotencyKey: string;
  caseId: string;
  doctorId: string;
  requestId: string;
  createdAt: string;
}

export type AppointmentCandidateMutationResult =
  | { ok: true; candidate: AppointmentCandidate; duplicate: boolean }
  | {
      ok: false;
      code:
        | "APPOINTMENT_CANDIDATE_EXPIRED"
        | "APPOINTMENT_CANDIDATE_UNAVAILABLE"
        | "APPOINTMENT_CANDIDATE_CASE_MISMATCH";
      message: string;
    };

export interface ExpertRepository {
  session: ExpertSession;
  sessions: ExpertSession[];
  invitations: ExpertInvitation[];
  cases: ConsultationCase[];
  appointmentCandidates: AppointmentCandidate[];
  appointmentCandidateOffers: AppointmentCandidateOfferRecord[];
  appointmentCandidateOperations: AppointmentCandidateOperationRecord[];
  invitationReceipts: Array<ExpertInvitationReceipt & { idempotencyKey: string; invitationId: string }>;
  onboardingDrafts: OnboardingDraftRecord[];
  actionReceipts: ExpertActionReceiptRecord[];
  workbenchState?: WorkbenchStateRecord | undefined;
  findSessionByToken(token: string): ExpertSession | undefined;
  createSession(input: Omit<ExpertSession, "id"> & { id?: string }): ExpertSession;
  saveSession(session?: ExpertSession): Promise<void>;
  upsertInvitation(invitation: ExpertInvitation): Promise<void>;
  upsertOnboardingDraft(draft: Omit<OnboardingDraftRecord, "updatedAt">): Promise<void>;
  upsertCase(caseItem: ConsultationCase, meta?: { invitationId?: string | undefined; queueItemId?: string | undefined }): Promise<void>;
  recordInvitationReceipt(receipt: ExpertInvitationReceipt & { idempotencyKey: string; invitationId: string }): Promise<void>;
  recordActionReceipt(receipt: Omit<ExpertActionReceiptRecord, "createdAt">): Promise<void>;
  saveWorkbenchState(summary: WorkbenchSummary): Promise<void>;
  expireAppointmentCandidates(now?: Date): Promise<void>;
  createAppointmentCandidateOffer(input: {
    caseId: string;
    expertId: string;
    idempotencyKey: string;
    candidates: AppointmentCandidate[];
  }): Promise<{ candidates: AppointmentCandidate[]; duplicate: boolean }>;
  bookAppointmentCandidate(input: {
    candidateId: string;
    caseId: string;
    doctorId: string;
    selectionId: string;
    idempotencyKey: string;
  }): Promise<AppointmentCandidateMutationResult>;
  releaseAppointmentCandidate(input: {
    candidateId: string;
    caseId: string;
    doctorId: string;
    releaseId: string;
    idempotencyKey: string;
  }): Promise<AppointmentCandidateMutationResult>;
}

interface CreateRepositoryOptions {
  seedCases?: ConsultationCase[];
}

export function createRepository(options: CreateRepositoryOptions = {}): ExpertRepository {
  const expert: ExpertProfile = {
    id: "expert-001",
    name: "王明远",
    mobileMasked: "139****5678",
    hospital: "安徽省中医院",
    department: "内分泌科",
    title: "主任医师",
    specialties: ["糖尿病", "高血压", "慢病综合管理"],
    hometownTag: "漆园乡贤",
    licenseNoMasked: "****3456",
    status: "active",
    availableSlots: ["周二 09:00-11:00", "周四 14:00-16:00"],
    serviceStatus: "available"
  };

  const repository: ExpertRepository = {
    session: {
      id: "session-expert-001",
      role: "expert",
      token: "dev-expert-session-token",
      expert
    },
    sessions: [],
    invitations: [
      {
        id: "inv-1001",
        inviteCode: "QYXY-2026",
        expertId: "expert-001",
        expertName: "王明远",
        mobileMasked: "139****5678",
        source: "漆园英贤专家入驻",
        status: "sent",
        expiresAt: "2026-08-31T23:59:59+08:00"
      }
    ],
    invitationReceipts: [],
    onboardingDrafts: [],
    actionReceipts: [],
    appointmentCandidates: [],
    appointmentCandidateOffers: [],
    appointmentCandidateOperations: [],
    cases: options.seedCases ?? [
      {
        id: "case-1001",
        caseNo: "MC-QY-20260723-001",
        status: "expert_invited",
        priority: "urgent",
        patient: {
          name: "李某",
          gender: "男",
          age: 68,
          phoneMasked: "138****1024",
          idNoMasked: "3416**********1024",
          allergyHistory: "无明确药物过敏史",
          pastHistory: "高血压病史 10 年，糖尿病病史 6 年"
        },
        localDoctorId: "doctor-1",
        localOrgName: "漆园社区卫生服务中心",
        department: "全科医学科",
        chiefComplaint: "头晕乏力 3 天，血压波动，空腹血糖偏高。",
        consultationPurpose: "请专家协助评估慢病控制情况，并给出会诊后处置建议。",
        invitedExpertId: "expert-001",
        attachments: [
          {
            id: "att-1001",
            type: "consultation_consent",
            name: "会诊同意书.pdf",
            fileUrl: "https://expert-api.local/files/case-1001/consent",
            description: "患者与医院已签署的会诊同意书",
            uploadedBy: "doctor-1",
            uploadedAt: "2026-07-23T08:00:00+08:00"
          },
          {
            id: "att-1002",
            type: "lab_report",
            name: "近期化验单.pdf",
            fileUrl: "https://expert-api.local/files/case-1001/lab",
            uploadedBy: "doctor-1",
            uploadedAt: "2026-07-23T08:10:00+08:00"
          }
        ],
        requiredAttachmentTypes: ["consultation_consent"],
        timeline: [
          {
            id: "tl-1001-1",
            status: "submitted",
            label: "医生已提交会诊申请",
            actorRole: "doctor",
            actorName: "张医生",
            at: "2026-07-23T08:20:00+08:00"
          },
          {
            id: "tl-1001-2",
            status: "expert_invited",
            label: "医生已发送专家邀约",
            actorRole: "doctor",
            actorName: "张医生",
            at: "2026-07-23T08:30:00+08:00"
          }
        ]
      },
      {
        id: "case-1002",
        caseNo: "MC-QY-20260723-002",
        status: "pending_expert_opinion",
        priority: "normal",
        patient: {
          name: "周某",
          gender: "女",
          age: 57,
          phoneMasked: "139****7721",
          pastHistory: "冠心病术后随访"
        },
        localDoctorId: "doctor-2",
        localOrgName: "漆园镇卫生院",
        department: "心血管内科",
        chiefComplaint: "胸闷间断发作一周。",
        consultationPurpose: "请专家给出会诊后用药和随访建议。",
        invitedExpertId: "expert-001",
        acceptedExpertId: "expert-001",
        attachments: [
          {
            id: "att-2001",
            type: "consultation_consent",
            name: "会诊同意书.pdf",
            fileUrl: "https://expert-api.local/files/case-1002/consent",
            uploadedBy: "doctor-2",
            uploadedAt: "2026-07-23T09:20:00+08:00"
          },
          {
            id: "att-2002",
            type: "ecg",
            name: "心电图.jpg",
            fileUrl: "https://expert-api.local/files/case-1002/ecg",
            uploadedBy: "doctor-2",
            uploadedAt: "2026-07-23T09:22:00+08:00"
          }
        ],
        requiredAttachmentTypes: ["consultation_consent"],
        appointment: {
          id: "appt-case-1002",
          candidateId: "candidate-case-1002",
          scheduledAt: "2026-07-24T15:00:00+08:00",
          endsAt: "2026-07-24T16:00:00+08:00",
          confirmedByDoctorId: "doctor-2",
          preparationNote: "请医生准备近期心电图和用药清单"
        },
        timeline: [
          {
            id: "tl-2001-1",
            status: "scheduled",
            label: "会诊预约时间已确认",
            actorRole: "expert",
            actorName: "王明远",
            at: "2026-07-23T10:00:00+08:00"
          },
          {
            id: "tl-2001-2",
            status: "pending_expert_opinion",
            label: "等待专家提交会诊建议",
            actorRole: "expert",
            actorName: "王明远",
            at: "2026-07-23T10:05:00+08:00"
          }
        ]
      }
    ],
    findSessionByToken(token) {
      return repository.sessions.find((session) => session.token === token);
    },
    createSession(input) {
      const session: ExpertSession = {
        ...input,
        id: input.id ?? `session-${input.expert.id}-${Date.now()}`
      };
      repository.sessions = repository.sessions.filter((item) => item.expert.id !== session.expert.id || item.id === session.id);
      const index = repository.sessions.findIndex((item) => item.id === session.id);
      if (index === -1) {
        repository.sessions.push(session);
      } else {
        repository.sessions[index] = session;
      }
      repository.session = session;
      return session;
    },
    async saveSession(session = repository.session) {
      const index = repository.sessions.findIndex((item) => item.id === session.id);
      if (index === -1) {
        repository.sessions.push(session);
      } else {
        repository.sessions[index] = session;
      }
      if (repository.session.id === session.id) {
        repository.session = session;
      }
    },
    async upsertInvitation(invitation) {
      const index = repository.invitations.findIndex((item) => item.id === invitation.id || item.inviteCode === invitation.inviteCode);
      if (index === -1) {
        repository.invitations.push(invitation);
      } else {
        repository.invitations[index] = invitation;
      }
    },
    async upsertOnboardingDraft(draft) {
      const record: OnboardingDraftRecord = {
        ...draft,
        updatedAt: new Date().toISOString()
      };
      const index = repository.onboardingDrafts.findIndex((item) => item.expertId === draft.expertId);
      if (index === -1) {
        repository.onboardingDrafts.push(record);
      } else {
        repository.onboardingDrafts[index] = record;
      }
    },
    async upsertCase(caseItem) {
      const storedCase = withCandidateSnapshot(repository, caseItem);
      const index = repository.cases.findIndex((item) => item.id === storedCase.id);
      if (index === -1) {
        repository.cases.push(storedCase);
      } else {
        repository.cases[index] = storedCase;
      }
    },
    async recordInvitationReceipt(receipt) {
      const index = repository.invitationReceipts.findIndex(
        (item) => item.idempotencyKey === receipt.idempotencyKey && item.invitationId === receipt.invitationId
      );
      if (index === -1) {
        repository.invitationReceipts.push(receipt);
      } else {
        repository.invitationReceipts[index] = receipt;
      }
    },
    async recordActionReceipt(receipt) {
      const record: ExpertActionReceiptRecord = {
        ...receipt,
        createdAt: new Date().toISOString()
      };
      const index = repository.actionReceipts.findIndex((item) => item.actionId === receipt.actionId);
      if (index === -1) {
        repository.actionReceipts.push(record);
      } else {
        repository.actionReceipts[index] = record;
      }
    },
    async saveWorkbenchState(summary) {
      repository.workbenchState = {
        expertId: repository.session.expert.id,
        summary,
        updatedAt: new Date().toISOString()
      };
    },
    async expireAppointmentCandidates(now = new Date()) {
      let changed = false;
      for (const candidate of repository.appointmentCandidates) {
        if (candidate.status === "held" && Date.parse(candidate.holdExpiresAt) <= now.getTime()) {
          candidate.status = "expired";
          changed = true;
        }
      }
      if (changed) {
        syncCandidateSnapshots(repository);
      }
    },
    async createAppointmentCandidateOffer(input) {
      const existing = repository.appointmentCandidateOffers.find(
        (item) =>
          item.caseId === input.caseId && item.expertId === input.expertId && item.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        return {
          candidates: repository.appointmentCandidates.filter((item) => existing.candidateIds.includes(item.id)),
          duplicate: true
        };
      }

      repository.appointmentCandidates.push(...input.candidates);
      repository.appointmentCandidateOffers.push({
        caseId: input.caseId,
        expertId: input.expertId,
        idempotencyKey: input.idempotencyKey,
        candidateIds: input.candidates.map((item) => item.id),
        createdAt: new Date().toISOString()
      });
      syncCandidateSnapshots(repository, input.caseId);
      return { candidates: input.candidates, duplicate: false };
    },
    async bookAppointmentCandidate(input) {
      await repository.expireAppointmentCandidates();
      const candidate = repository.appointmentCandidates.find((item) => item.id === input.candidateId);
      if (!candidate) {
        return unavailableCandidate();
      }
      if (candidate.caseId !== input.caseId) {
        return caseMismatchCandidate();
      }
      const replay = repository.appointmentCandidateOperations.find(
        (item) => item.candidateId === candidate.id && item.operation === "book" && item.idempotencyKey === input.idempotencyKey
      );
      if (replay) {
        return { ok: true, candidate, duplicate: true };
      }
      if (candidate.status === "expired") {
        return expiredCandidate();
      }
      if (candidate.status !== "held") {
        return unavailableCandidate();
      }

      candidate.status = "booked";
      repository.appointmentCandidateOperations.push({
        candidateId: candidate.id,
        operation: "book",
        idempotencyKey: input.idempotencyKey,
        caseId: input.caseId,
        doctorId: input.doctorId,
        requestId: input.selectionId,
        createdAt: new Date().toISOString()
      });
      syncCandidateSnapshots(repository, candidate.caseId);
      return { ok: true, candidate, duplicate: false };
    },
    async releaseAppointmentCandidate(input) {
      await repository.expireAppointmentCandidates();
      const candidate = repository.appointmentCandidates.find((item) => item.id === input.candidateId);
      if (!candidate) {
        return unavailableCandidate();
      }
      if (candidate.caseId !== input.caseId) {
        return caseMismatchCandidate();
      }
      const replay = repository.appointmentCandidateOperations.find(
        (item) => item.candidateId === candidate.id && item.operation === "release" && item.idempotencyKey === input.idempotencyKey
      );
      if (replay) {
        return { ok: true, candidate, duplicate: true };
      }
      if (!["held", "booked"].includes(candidate.status)) {
        return { ok: true, candidate, duplicate: true };
      }

      candidate.status = "released";
      repository.appointmentCandidateOperations.push({
        candidateId: candidate.id,
        operation: "release",
        idempotencyKey: input.idempotencyKey,
        caseId: input.caseId,
        doctorId: input.doctorId,
        requestId: input.releaseId,
        createdAt: new Date().toISOString()
      });
      syncCandidateSnapshots(repository, candidate.caseId);
      return { ok: true, candidate, duplicate: false };
    }
  };

  repository.sessions = [repository.session];

  return repository;
}

function syncCandidateSnapshots(repository: ExpertRepository, caseId?: string) {
  for (let index = 0; index < repository.cases.length; index += 1) {
    const caseItem = repository.cases[index]!;
    if (caseId && caseItem.id !== caseId) {
      continue;
    }

    repository.cases[index] = withCandidateSnapshot(repository, caseItem);
  }
}

function withCandidateSnapshot(repository: ExpertRepository, caseItem: ConsultationCase) {
  const candidates = repository.appointmentCandidates.filter((item) => item.caseId === caseItem.id);
  return candidates.length > 0 ? { ...caseItem, appointmentCandidates: candidates } : caseItem;
}

function unavailableCandidate(): AppointmentCandidateMutationResult {
  return {
    ok: false,
    code: "APPOINTMENT_CANDIDATE_UNAVAILABLE",
    message: "候选时段已不可用，请刷新后重新选择"
  };
}

function expiredCandidate(): AppointmentCandidateMutationResult {
  return {
    ok: false,
    code: "APPOINTMENT_CANDIDATE_EXPIRED",
    message: "候选时段已过期，请刷新后重新选择"
  };
}

function caseMismatchCandidate(): AppointmentCandidateMutationResult {
  return {
    ok: false,
    code: "APPOINTMENT_CANDIDATE_CASE_MISMATCH",
    message: "候选时段不属于当前会诊单"
  };
}
