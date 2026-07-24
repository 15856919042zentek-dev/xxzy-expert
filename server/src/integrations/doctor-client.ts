import type { ConsultationCase, ExpertActionCallback } from "../domain/contracts.js";

export interface DoctorActionResult {
  ok: boolean;
  status: number;
  errorCode?: string | undefined;
  case?: ConsultationCase | undefined;
}

export interface DoctorClient {
  sendExpertAction(caseId: string, callback: ExpertActionCallback, idempotencyKey: string): Promise<DoctorActionResult>;
  getCase(caseId: string): Promise<ConsultationCase | undefined>;
  listCases(status?: string): Promise<ConsultationCase[]>;
}

export function createDoctorClient(options: {
  baseUrl?: string | undefined;
  internalServiceToken?: string | undefined;
  fallbackCases: () => ConsultationCase[];
}): DoctorClient {
  if (!options.baseUrl) {
    return createLocalDoctorClient(options.fallbackCases);
  }

  const baseUrl = options.baseUrl.replace(/\/$/, "");

  return {
    async sendExpertAction(caseId, callback, idempotencyKey) {
      try {
        const response = await fetch(`${baseUrl}/api/internal/cases/${caseId}/expert-actions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-internal-service-token": options.internalServiceToken ?? "",
            "x-idempotency-key": idempotencyKey
          },
          body: JSON.stringify(callback)
        });

        if (!response.ok) {
          return { ok: false, status: response.status, errorCode: "DOCTOR_API_REJECTED" };
        }

        const body = (await response.json()) as { case?: ConsultationCase };
        return { ok: true, status: response.status, case: body.case };
      } catch {
        return { ok: false, status: 503, errorCode: "DOCTOR_API_UNAVAILABLE" };
      }
    },
    async getCase(caseId) {
      try {
        const response = await fetch(`${baseUrl}/api/internal/cases/${caseId}`, {
          headers: {
            "x-internal-service-token": options.internalServiceToken ?? ""
          }
        });

        if (!response.ok) {
          return undefined;
        }

        const body = (await response.json()) as { case?: ConsultationCase };
        return body.case;
      } catch {
        return undefined;
      }
    },
    async listCases(status) {
      try {
        const search = status ? `?status=${encodeURIComponent(status)}` : "";
        const response = await fetch(`${baseUrl}/api/internal/cases${search}`, {
          headers: {
            "x-internal-service-token": options.internalServiceToken ?? ""
          }
        });

        if (!response.ok) {
          return [];
        }

        const body = (await response.json()) as { items?: ConsultationCase[] };
        return body.items ?? [];
      } catch {
        return [];
      }
    }
  };
}

function createLocalDoctorClient(fallbackCases: () => ConsultationCase[]): DoctorClient {
  return {
    async sendExpertAction(_caseId, _callback) {
      return { ok: true, status: 200 };
    },
    async getCase(caseId) {
      return fallbackCases().find((item) => item.id === caseId);
    },
    async listCases(status) {
      return status ? fallbackCases().filter((item) => item.status === status) : fallbackCases();
    }
  };
}
