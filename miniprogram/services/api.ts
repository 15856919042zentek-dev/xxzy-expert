import type {
  ConsultationCase,
  AppointmentCandidateInput,
  ExpertInvitation,
  ExpertOpinionInput,
  ExpertProfile,
  WorkbenchResponse
} from "../types/contracts";
import { request } from "./request";

export interface ExpertSessionResponse {
  id: string;
  role: "expert";
  token?: string;
  expiresIn?: number;
  expert: ExpertProfile;
}

export function login(data: { mobile: string; password?: string; verificationCode?: string }) {
  return request<ExpertSessionResponse, { mobile: string; password?: string; verificationCode?: string }>("/api/auth/login", {
    method: "POST",
    data
  });
}

export function getCurrentExpert() {
  return request<ExpertSessionResponse>("/api/auth/me");
}

export function getWorkbench() {
  return request<WorkbenchResponse>("/api/workbench");
}

export function getInvitation(code: string) {
  return request<ExpertInvitation>(`/api/expert-invitations/${code}`);
}

export function claimInvitation(code: string) {
  return request<{ invitation: ExpertInvitation; expert: ExpertProfile }>(`/api/expert-invitations/${code}/claim`, {
    method: "POST"
  });
}

export function submitExpertProfile(expertId: string, data: Partial<ExpertProfile>) {
  return request<ExpertProfile, Partial<ExpertProfile>>(`/api/experts/${expertId}/profile`, {
    method: "POST",
    data
  });
}

export function listCases(status?: string) {
  const query = status ? `?status=${status}` : "";
  return request<{ items: ConsultationCase[] }>(`/api/cases${query}`);
}

export function getCase(caseId: string) {
  return request<ConsultationCase>(`/api/cases/${caseId}`);
}

export function requestMoreInfo(caseId: string, note: string) {
  return request<ConsultationCase, { note: string }>(`/api/cases/${caseId}/request-more-info`, {
    method: "POST",
    data: { note }
  });
}

export function acceptCase(caseId: string) {
  return request<ConsultationCase>(`/api/cases/${caseId}/accept`, { method: "POST" });
}

export function declineCase(caseId: string, reason: string) {
  return request<ConsultationCase, { reason: string }>(`/api/cases/${caseId}/decline`, {
    method: "POST",
    data: { reason }
  });
}

export function submitAppointmentCandidates(caseId: string, candidates: AppointmentCandidateInput[], idempotencyKey: string) {
  return request<ConsultationCase, { candidates: AppointmentCandidateInput[] }>(`/api/cases/${caseId}/appointment-candidates`, {
    method: "POST",
    data: { candidates },
    header: { "x-idempotency-key": idempotencyKey }
  });
}

export function submitOpinion(caseId: string, opinion: ExpertOpinionInput, idempotencyKey: string) {
  return request<ConsultationCase, ExpertOpinionInput>(`/api/cases/${caseId}/expert-opinion`, {
    method: "POST",
    data: opinion,
    header: { "x-idempotency-key": idempotencyKey }
  });
}
