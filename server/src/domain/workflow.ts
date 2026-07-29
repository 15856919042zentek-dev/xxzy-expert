import type {
  ConsultationAppointment,
  ConsultationCase,
  ExpertOpinion,
  ExpertOpinionInput
} from "./contracts.js";

export const EXPERT_CASE_STATUSES = [
  "expert_invited",
  "needs_more_info",
  "expert_accepted",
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
  | { type: "confirm_appointment"; proposalId: string; scheduledAt: string; preparationNote?: string | undefined }
  | {
      type: "submit_opinion";
      opinion: ExpertOpinionInput;
    };

export interface WorkbenchSummary {
  pendingInvites: ConsultationCase[];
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

  return {
    pendingInvites,
    todoCounts: {
      pendingReview: pendingInvites.length,
      scheduled: expertCases.filter((item) => item.status === "scheduled").length,
      pendingOpinion: expertCases.filter((item) => item.status === "pending_expert_opinion").length,
      needsMoreInfo: expertCases.filter((item) => item.status === "needs_more_info").length
    }
  };
}

export function applyExpertAction(caseItem: ConsultationCase, action: ExpertAction): ConsultationCase {
  if (action.type === "confirm_appointment") {
    return confirmAppointment(caseItem, action.proposalId, action.scheduledAt, action.preparationNote);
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

function confirmAppointment(
  caseItem: ConsultationCase,
  proposalId: string,
  scheduledAt: string,
  preparationNote?: string
): ConsultationCase {
  if (!["expert_accepted", "scheduled"].includes(caseItem.status)) {
    throw new Error("Only accepted cases can confirm appointment");
  }

  if (!scheduledAt.trim()) {
    throw new ExpertWorkflowError("APPOINTMENT_TIME_INVALID", "scheduledAt is required");
  }

  const proposal = caseItem.appointmentProposal;
  if (!proposal) {
    throw new ExpertWorkflowError("APPOINTMENT_PROPOSAL_REQUIRED", "等待医生提交预约时间");
  }

  const requestedNote = preparationNote?.trim() || undefined;
  const proposedNote = proposal.preparationNote?.trim() || undefined;
  if (proposalId !== proposal.proposalId || scheduledAt !== proposal.scheduledAt || requestedNote !== proposedNote) {
    throw new ExpertWorkflowError("APPOINTMENT_PROPOSAL_MISMATCH", "预约提议已变更或失效，请刷新后重新确认");
  }

  const appointment: ConsultationAppointment = {
    id: caseItem.appointment?.id ?? `appt-${caseItem.id}`,
    proposalId: proposal.proposalId,
    scheduledAt: proposal.scheduledAt,
    confirmedByDoctorId: caseItem.localDoctorId,
    ...(caseItem.invitedExpertId ? { confirmedByExpertId: caseItem.invitedExpertId } : {})
  };

  if (proposedNote) {
    appointment.preparationNote = proposedNote;
  }

  if (!assertNoVideoFields(appointment)) {
    throw new Error("Appointment payload cannot contain video or meeting fields");
  }

  return appendTimeline(
    {
      ...caseItem,
      status: "scheduled",
      appointment
    },
    "scheduled",
    "会诊预约时间已确认"
  );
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
