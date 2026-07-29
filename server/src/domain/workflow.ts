import type {
  AppointmentCandidate,
  AppointmentCandidateInput,
  ConsultationCase,
  ExpertOpinion,
  ExpertOpinionInput
} from "./contracts.js";

export const EXPERT_CASE_STATUSES = [
  "expert_invited",
  "needs_more_info",
  "expert_accepted",
  "pending_doctor_schedule",
  "scheduled",
  "pending_expert_opinion",
  "pending_doctor_confirm",
  "completed",
  "archived",
  "expert_declined"
] as const;

export type ExpertCaseStatus = (typeof EXPERT_CASE_STATUSES)[number];

export type ExpertAction =
  | { type: "request_more_info"; note: string }
  | { type: "accept" }
  | { type: "decline"; reason: string }
  | { type: "offer_appointment_candidates"; candidates: AppointmentCandidate[] }
  | {
      type: "submit_opinion";
      opinion: ExpertOpinionInput;
    };

export interface WorkbenchSummary {
  pendingInvites: ConsultationCase[];
  scheduledAppointments: ConsultationCase[];
  todoCounts: {
    pendingReview: number;
    scheduled: number;
    pendingOpinion: number;
    needsMoreInfo: number;
  };
}

export class ExpertWorkflowError extends Error {
  constructor(
    public readonly code:
      | "APPOINTMENT_PROPOSAL_REQUIRED"
      | "APPOINTMENT_PROPOSAL_MISMATCH"
      | "APPOINTMENT_TIME_INVALID"
      | "APPOINTMENT_CANDIDATE_COUNT_INVALID"
      | "APPOINTMENT_CANDIDATE_TIME_INVALID"
      | "APPOINTMENT_CANDIDATE_OVERLAP"
      | "APPOINTMENT_CANDIDATE_CONFLICT"
      | "EXPERT_ACTION_INVALID",
    message: string
  ) {
    super(message);
  }
}

const blockedAppointmentKeys = [
  "meeting",
  "meetingurl",
  "meetinglink",
  "meetingno",
  "conference",
  "video",
  "trtc",
  "livepusher",
  "liveplayer"
];

export function summarizeWorkbench(cases: ConsultationCase[]): WorkbenchSummary {
  const expertCases = cases.filter((item) => EXPERT_CASE_STATUSES.includes(item.status as ExpertCaseStatus));
  const pendingInvites = expertCases
    .filter((item) => item.status === "expert_invited")
    .sort((left, right) => Number(right.priority === "urgent") - Number(left.priority === "urgent"));

  const scheduledAppointments = expertCases.filter((item) => item.status === "scheduled" && item.appointment);

  return {
    pendingInvites,
    scheduledAppointments,
    todoCounts: {
      pendingReview: pendingInvites.length,
      scheduled: expertCases.filter((item) => item.status === "scheduled").length,
      pendingOpinion: expertCases.filter((item) => item.status === "pending_expert_opinion").length,
      needsMoreInfo: expertCases.filter((item) => item.status === "needs_more_info").length
    }
  };
}

export function applyExpertAction(caseItem: ConsultationCase, action: ExpertAction): ConsultationCase {
  if (action.type === "offer_appointment_candidates") {
    return offerAppointmentCandidates(caseItem, action.candidates);
  }

  if (action.type === "submit_opinion") {
    return submitOpinion(caseItem, action.opinion);
  }

  if (caseItem.status !== "expert_invited") {
    throw new Error("Only expert_invited cases can be pre-reviewed");
  }

  if (action.type === "request_more_info") {
    return appendTimeline(
      {
        ...caseItem,
        status: "needs_more_info"
      },
      "needs_more_info",
      `专家要求补充资料：${action.note}`
    );
  }

  if (action.type === "accept") {
    const nextCase: ConsultationCase = {
      ...caseItem,
      status: "expert_accepted",
      ...(caseItem.invitedExpertId ? { acceptedExpertId: caseItem.invitedExpertId } : {})
    };

    return appendTimeline(nextCase, "expert_accepted", "专家已接受邀约");
  }

  return appendTimeline(
    {
      ...caseItem,
      status: "expert_declined"
    },
    "expert_declined",
    `专家婉拒邀约：${action.reason}`
  );
}

export function assertNoVideoFields(value: unknown): boolean {
  if (value === null || typeof value !== "object") {
    return true;
  }

  return Object.entries(value as Record<string, unknown>).every(([key, nested]) => {
    const normalized = key.toLowerCase().replace(/[_-]/g, "");
    if (blockedAppointmentKeys.some((blocked) => normalized.includes(blocked))) {
      return false;
    }

    return assertNoVideoFields(nested);
  });
}

export function validateAppointmentCandidateInputs(
  inputs: AppointmentCandidateInput[],
  existingCandidates: AppointmentCandidate[],
  expertId: string,
  now = new Date()
) {
  if (inputs.length < 1 || inputs.length > 5) {
    throw new ExpertWorkflowError("APPOINTMENT_CANDIDATE_COUNT_INVALID", "请提供 1 至 5 个候选时段");
  }

  const normalized = inputs.map((input) => {
    const startsAt = normalizeRfc3339(input.startsAt);
    const endsAt = normalizeRfc3339(input.endsAt);
    const holdExpiresAt = normalizeRfc3339(input.holdExpiresAt);
    if (!startsAt || !endsAt || !holdExpiresAt) {
      throw new ExpertWorkflowError("APPOINTMENT_CANDIDATE_TIME_INVALID", "候选时段必须使用 RFC3339 时间");
    }

    if (Date.parse(startsAt) >= Date.parse(endsAt) || Date.parse(holdExpiresAt) >= Date.parse(startsAt)) {
      throw new ExpertWorkflowError("APPOINTMENT_CANDIDATE_TIME_INVALID", "候选时段的开始、结束和保留截止时间无效");
    }

    if (Date.parse(holdExpiresAt) <= now.getTime()) {
      throw new ExpertWorkflowError("APPOINTMENT_CANDIDATE_TIME_INVALID", "候选时段的保留截止时间已过期");
    }

    return { startsAt, endsAt, holdExpiresAt };
  });

  for (let index = 0; index < normalized.length; index += 1) {
    const current = normalized[index]!;
    for (const other of normalized.slice(index + 1)) {
      if (rangesOverlap(current.startsAt, current.endsAt, other.startsAt, other.endsAt)) {
        throw new ExpertWorkflowError("APPOINTMENT_CANDIDATE_OVERLAP", "同一批候选时段不能重叠");
      }
    }
  }

  for (const candidate of existingCandidates) {
    if (candidate.expertId !== expertId || !["held", "booked"].includes(candidate.status)) {
      continue;
    }

    for (const item of normalized) {
      if (rangesOverlap(item.startsAt, item.endsAt, candidate.startsAt, candidate.endsAt)) {
        throw new ExpertWorkflowError("APPOINTMENT_CANDIDATE_CONFLICT", "候选时段与已有保留或已锁定时段冲突");
      }
    }
  }

  return normalized;
}

function offerAppointmentCandidates(caseItem: ConsultationCase, candidates: AppointmentCandidate[]) {
  if (caseItem.status !== "expert_accepted") {
    throw new Error("Only accepted cases can offer appointment candidates");
  }

  return appendTimeline(
    {
      ...caseItem,
      status: "pending_doctor_schedule",
      appointmentCandidates: candidates
    },
    "pending_doctor_schedule",
    "专家已提供候选会诊时段，等待医生协调选择"
  );
}

function normalizeRfc3339(value: string) {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    return undefined;
  }

  const time = Date.parse(trimmed);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

function rangesOverlap(startsAt: string, endsAt: string, otherStartsAt: string, otherEndsAt: string) {
  return Date.parse(startsAt) < Date.parse(otherEndsAt) && Date.parse(otherStartsAt) < Date.parse(endsAt);
}

function submitOpinion(
  caseItem: ConsultationCase,
  opinion: ExpertOpinionInput
): ConsultationCase {
  if (!["scheduled", "pending_expert_opinion"].includes(caseItem.status)) {
    throw new Error("Only scheduled or pending_expert_opinion cases can receive expert opinion");
  }

  if (!opinion.diagnosisSuggestion.trim() || !opinion.treatmentSuggestion.trim()) {
    throw new Error("diagnosisSuggestion and treatmentSuggestion are required");
  }

  const expertOpinion: ExpertOpinion = {
    id: `opinion-${caseItem.id}`,
    caseId: caseItem.id,
    expertId: caseItem.invitedExpertId ?? "expert-unknown",
    diagnosisSuggestion: opinion.diagnosisSuggestion.trim(),
    treatmentSuggestion: opinion.treatmentSuggestion.trim(),
    submittedAt: new Date().toISOString()
  };

  for (const field of [
    "examinationSuggestion",
    "referralSuggestion",
    "riskNotice",
    "followUpSuggestion"
  ] as const) {
    const value = opinion[field]?.trim();
    if (value) {
      expertOpinion[field] = value;
    }
  }

  return appendTimeline(
    {
      ...caseItem,
      status: "pending_doctor_confirm",
      expertOpinion
    },
    "pending_doctor_confirm",
    "专家已提交会诊建议"
  );
}

function appendTimeline(caseItem: ConsultationCase, status: ConsultationCase["status"], label: string): ConsultationCase {
  return {
    ...caseItem,
    timeline: [
      ...caseItem.timeline,
      {
        id: `tl-${caseItem.id}-${caseItem.timeline.length + 1}`,
        status,
        label,
        actorRole: "expert",
        actorName: "王明远",
        at: new Date().toISOString()
      }
    ]
  };
}
