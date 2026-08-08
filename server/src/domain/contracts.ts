export type ID = string;
export type ISODateTime = string;

export type UserRole = "operator" | "doctor" | "expert";

export type ExpertOnboardingStatus =
  | "invited"
  | "profile_submitted"
  | "under_review"
  | "active"
  | "paused"
  | "rejected";

export interface ExpertProfile {
  id: ID;
  name: string;
  mobileMasked: string;
  hospital: string;
  department: string;
  title: string;
  specialties: string[];
  hometownTag?: string | undefined;
  licenseNoMasked?: string | undefined;
  status: ExpertOnboardingStatus;
  availableSlots: string[];
  serviceStatus: "available" | "busy" | "offline" | "paused";
  availabilityConsent?: boolean;
}

export interface ExpertInvitation {
  id: ID;
  inviteCode: string;
  expertId: ID;
  expertName: string;
  mobileMasked: string;
  source: string;
  status: "created" | "sent" | "claimed" | "expired" | "cancelled";
  expiresAt: ISODateTime;
}

export type ConsultationStatus =
  | "draft"
  | "submitted"
  | "expert_invited"
  | "needs_more_info"
  | "expert_accepted"
  | "pending_doctor_schedule"
  | "scheduled"
  | "pending_expert_opinion"
  | "pending_doctor_confirm"
  | "completed"
  | "archived"
  | "expert_declined"
  | "cancelled"
  | "closed_incomplete";

export type CasePriority = "normal" | "urgent";

export interface PatientSnapshot {
  name: string;
  gender: "男" | "女" | "未知";
  age: number;
  phoneMasked?: string;
  idNoMasked?: string;
  allergyHistory?: string;
  pastHistory?: string;
}

export type AttachmentType =
  | "consultation_consent"
  | "lab_report"
  | "imaging"
  | "ecg"
  | "medication_list"
  | "tongue_face"
  | "other";

export interface CaseAttachment {
  id: ID;
  type: AttachmentType;
  name: string;
  fileUrl?: string;
  description?: string;
  uploadedBy: ID;
  uploadedAt: ISODateTime;
}

export interface ConsultationAppointment {
  id: ID;
  candidateId: ID;
  scheduledAt: ISODateTime;
  endsAt: ISODateTime;
  confirmedByDoctorId: ID;
  preparationNote?: string;
}

export type AppointmentCandidateStatus = "held" | "booked" | "released" | "expired";

export interface AppointmentCandidate {
  id: ID;
  caseId: ID;
  expertId: ID;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  status: AppointmentCandidateStatus;
  holdExpiresAt: ISODateTime;
  createdAt: ISODateTime;
}

export interface AppointmentCandidateInput {
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  holdExpiresAt: ISODateTime;
}

export interface ExpertOpinion {
  id: ID;
  caseId: ID;
  expertId: ID;
  diagnosisSuggestion: string;
  examinationSuggestion?: string;
  treatmentSuggestion: string;
  referralSuggestion?: string;
  riskNotice?: string;
  followUpSuggestion?: string;
  submittedAt: ISODateTime;
}

export interface ExpertOpinionInput {
  diagnosisSuggestion: string;
  examinationSuggestion?: string | undefined;
  treatmentSuggestion: string;
  referralSuggestion?: string | undefined;
  riskNotice?: string | undefined;
  followUpSuggestion?: string | undefined;
}

export interface DoctorDisposition {
  id: ID;
  caseId: ID;
  doctorId: ID;
  adopted: "yes" | "partial" | "no";
  localTreatmentNote: string;
  followUpPlan?: string;
  referralPlan?: string;
  confirmedAt: ISODateTime;
}

export interface TimelineItem {
  id: ID;
  status: ConsultationStatus;
  label: string;
  actorRole: UserRole;
  actorName: string;
  at: ISODateTime;
}

export interface ConsultationCase {
  id: ID;
  caseNo: string;
  status: ConsultationStatus;
  priority: CasePriority;
  patient: PatientSnapshot;
  localDoctorId: ID;
  localOrgName: string;
  department: string;
  chiefComplaint: string;
  consultationPurpose: string;
  invitedExpertId?: ID;
  acceptedExpertId?: ID;
  attachments: CaseAttachment[];
  requiredAttachmentTypes: AttachmentType[];
  appointmentCandidates?: AppointmentCandidate[];
  appointment?: ConsultationAppointment;
  expertOpinion?: ExpertOpinion;
  doctorDisposition?: DoctorDisposition;
  timeline: TimelineItem[];
}

export interface ExpertSession {
  id: ID;
  role: "expert";
  token: string;
  expert: ExpertProfile;
  memberStatus?: "pending" | "active" | "inactive" | "left" | "paused";
  memberRoleType?: string;
  mobile?: string;
}

export interface ExpertInvitationDelivery {
  invitationId: ID;
  caseId: ID;
  caseNo: string;
  expertId: ID;
  priority: CasePriority;
  patient: PatientSnapshot;
  chiefComplaint: string;
  consultationPurpose: string;
  attachments: CaseAttachment[];
  invitedAt: ISODateTime;
}

export interface ExpertInvitationReceipt {
  queueItemId: ID;
  caseId: ID;
  status: "queued" | "duplicate";
}

export type ExpertActionType =
  | "request_more_info"
  | "accept"
  | "decline"
  | "offer_appointment_candidates"
  | "submit_opinion";

export interface ExpertActionCallback {
  actionId: ID;
  expertId: ID;
  type: ExpertActionType;
  occurredAt: ISODateTime;
  note?: string;
  reason?: string;
  appointmentCandidates?: AppointmentCandidate[];
  opinion?: ExpertOpinionInput;
}
