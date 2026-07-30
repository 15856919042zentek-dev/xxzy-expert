import { z } from "zod";
import type { ConsultationCase, ExpertActionCallback, TimelineItem } from "../domain/contracts.js";

export interface DoctorActionResult {
  ok: boolean;
  status: number;
  errorCode?: string | undefined;
  errorMessage?: string | undefined;
  case?: ConsultationCase | undefined;
  timelineItem?: TimelineItem | undefined;
  duplicate?: boolean | undefined;
}

export interface DoctorClient {
  sendExpertAction(caseId: string, callback: ExpertActionCallback, idempotencyKey: string): Promise<DoctorActionResult>;
  getCase(caseId: string): Promise<ConsultationCase | undefined>;
  listCases(status?: string): Promise<ConsultationCase[]>;
}

export function createDoctorClient(options: {
  baseUrl?: string | undefined;
  internalServiceToken?: string | undefined;
}): DoctorClient {
  if (!options.baseUrl || !options.internalServiceToken) {
    return createUnavailableDoctorClient();
  }

  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const internalServiceToken = options.internalServiceToken;

  return {
    async sendExpertAction(caseId, callback, idempotencyKey) {
      try {
        const response = await fetch(`${baseUrl}/api/internal/cases/${caseId}/expert-actions`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-internal-service-token": internalServiceToken,
            "x-idempotency-key": idempotencyKey
          },
          body: JSON.stringify(callback)
        });

        if (!response.ok) {
          const error = await readDoctorError(response);
          return {
            ok: false,
            status: response.status,
            errorCode: error.code ?? "DOCTOR_API_REJECTED",
            ...(error.message ? { errorMessage: error.message } : {})
          };
        }

        const body = await response.json();
        const callbackResponse = expertActionCallbackResponseSchema.safeParse(body);

        if (!callbackResponse.success || callbackResponse.data.case.id !== caseId) {
          return { ok: false, status: 502, errorCode: "DOCTOR_API_INVALID_RESPONSE" };
        }

        return {
          ok: true,
          status: response.status,
          case: normalizeConsultationCase(callbackResponse.data.case as unknown as ConsultationCase),
          timelineItem: callbackResponse.data.timelineItem as unknown as TimelineItem,
          duplicate: callbackResponse.data.duplicate
        };
      } catch {
        return { ok: false, status: 503, errorCode: "DOCTOR_API_UNAVAILABLE" };
      }
    },
    async getCase(caseId) {
      try {
        const response = await fetch(`${baseUrl}/api/internal/cases/${caseId}`, {
          headers: {
            "x-internal-service-token": internalServiceToken
          }
        });

        if (!response.ok) {
          return undefined;
        }

        const body = (await response.json()) as { case?: ConsultationCase };
        return body.case ? normalizeConsultationCase(body.case) : undefined;
      } catch {
        return undefined;
      }
    },
    async listCases(status) {
      try {
        const search = status ? `?status=${encodeURIComponent(status)}` : "";
        const response = await fetch(`${baseUrl}/api/internal/cases${search}`, {
          headers: {
            "x-internal-service-token": internalServiceToken
          }
        });

        if (!response.ok) {
          return [];
        }

        const body = (await response.json()) as { items?: ConsultationCase[] };
        return (body.items ?? []).map(normalizeConsultationCase);
      } catch {
        return [];
      }
    }
  };
}

function normalizeConsultationCase(caseItem: ConsultationCase): ConsultationCase {
  const compatible = caseItem as ConsultationCase & {
    opinion?: ConsultationCase["expertOpinion"];
    disposition?: ConsultationCase["doctorDisposition"];
  };

  return {
    ...caseItem,
    ...(!caseItem.expertOpinion && compatible.opinion ? { expertOpinion: compatible.opinion } : {}),
    ...(!caseItem.doctorDisposition && compatible.disposition ? { doctorDisposition: compatible.disposition } : {})
  };
}

const timelineItemSchema = z.object({
  id: z.string(),
  status: z.string(),
  label: z.string(),
  actorRole: z.string(),
  actorName: z.string(),
  at: z.string()
});

const expertActionCallbackResponseSchema = z.object({
  case: z.object({ id: z.string() }).passthrough(),
  timelineItem: timelineItemSchema.passthrough(),
  duplicate: z.boolean()
});

async function readDoctorError(response: Response) {
  try {
    const body: unknown = await response.json();
    const parsed = z.object({ code: z.string().optional(), message: z.string().optional() }).safeParse(body);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

function createUnavailableDoctorClient(): DoctorClient {
  return {
    async sendExpertAction() {
      return { ok: false, status: 503, errorCode: "DOCTOR_API_CONFIG_MISSING" };
    },
    async getCase() {
      return undefined;
    },
    async listCases() {
      return [];
    }
  };
}
