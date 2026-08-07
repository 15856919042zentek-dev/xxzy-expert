import { z } from "zod";
import type { ExpertInvitation, ExpertProfile } from "../domain/contracts.js";

export interface AdminClientResult<T> {
  ok: boolean;
  status: number;
  errorCode?: string | undefined;
  data?: T | undefined;
}

export interface AdminClaimInvitationResult {
  invitation: ExpertInvitation;
  expert: ExpertProfile;
}

export interface AdminOnboardingStatus {
  status: ExpertProfile["status"];
  serviceStatus: ExpertProfile["serviceStatus"];
  availabilityConsent?: boolean | undefined;
}

export interface AdminClient {
  claimInvitation(inviteCode: string, expertId: string, idempotencyKey: string): Promise<AdminClientResult<AdminClaimInvitationResult>>;
  submitOnboardingProfile(
    expertId: string,
    profile: Partial<ExpertProfile>,
    idempotencyKey: string
  ): Promise<AdminClientResult<ExpertProfile>>;
  getOnboardingStatus(expertId: string): Promise<AdminClientResult<AdminOnboardingStatus>>;
}

export function createAdminClient(options: {
  baseUrl?: string | undefined;
  internalServiceToken?: string | undefined;
}): AdminClient {
  if (!options.baseUrl || !options.internalServiceToken) {
    return createUnavailableAdminClient();
  }

  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const internalServiceToken = options.internalServiceToken;

  return {
    async claimInvitation(inviteCode, expertId, idempotencyKey) {
      return postJson(
        `${baseUrl}/api/internal/expert-invitations/${encodeURIComponent(inviteCode)}/claim`,
        internalServiceToken,
        idempotencyKey,
        { expertId },
        claimInvitationResponseSchema
      );
    },
    async submitOnboardingProfile(expertId, profile, idempotencyKey) {
      return putJson(
        `${baseUrl}/api/internal/experts/${encodeURIComponent(expertId)}/onboarding-profile`,
        internalServiceToken,
        idempotencyKey,
        profile,
        expertProfileSchema
      );
    },
    async getOnboardingStatus(expertId) {
      return getJson(
        `${baseUrl}/api/internal/experts/${encodeURIComponent(expertId)}/onboarding-status`,
        internalServiceToken,
        onboardingStatusSchema
      );
    }
  };
}

async function getJson<T>(url: string, internalServiceToken: string, schema: z.ZodType<T>): Promise<AdminClientResult<T>> {
  try {
    const response = await fetch(url, {
      headers: {
        accept: "application/json",
        "x-internal-service-token": internalServiceToken
      }
    });

    return parseAdminResponse(response, schema);
  } catch {
    return { ok: false, status: 503, errorCode: "ADMIN_API_UNAVAILABLE" };
  }
}

async function postJson<T>(
  url: string,
  internalServiceToken: string,
  idempotencyKey: string,
  body: unknown,
  schema: z.ZodType<T>
): Promise<AdminClientResult<T>> {
  return writeJson("POST", url, internalServiceToken, idempotencyKey, body, schema);
}

async function putJson<T>(
  url: string,
  internalServiceToken: string,
  idempotencyKey: string,
  body: unknown,
  schema: z.ZodType<T>
): Promise<AdminClientResult<T>> {
  return writeJson("PUT", url, internalServiceToken, idempotencyKey, body, schema);
}

async function writeJson<T>(
  method: "POST" | "PUT",
  url: string,
  internalServiceToken: string,
  idempotencyKey: string,
  body: unknown,
  schema: z.ZodType<T>
): Promise<AdminClientResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: {
        "content-type": "application/json",
        "x-internal-service-token": internalServiceToken,
        "x-idempotency-key": idempotencyKey
      },
      body: JSON.stringify(body)
    });

    return parseAdminResponse(response, schema);
  } catch {
    return { ok: false, status: 503, errorCode: "ADMIN_API_UNAVAILABLE" };
  }
}

async function parseAdminResponse<T>(response: Response, schema: z.ZodType<T>): Promise<AdminClientResult<T>> {
  if (!response.ok) {
    return { ok: false, status: response.status, errorCode: "ADMIN_API_REJECTED" };
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) {
    return { ok: false, status: 502, errorCode: "ADMIN_API_INVALID_RESPONSE" };
  }

  return { ok: true, status: response.status, data: parsed.data };
}

function createUnavailableAdminClient(): AdminClient {
  return {
    async claimInvitation() {
      return { ok: false, status: 503, errorCode: "ADMIN_API_CONFIG_MISSING" };
    },
    async submitOnboardingProfile() {
      return { ok: false, status: 503, errorCode: "ADMIN_API_CONFIG_MISSING" };
    },
    async getOnboardingStatus() {
      return { ok: false, status: 503, errorCode: "ADMIN_API_CONFIG_MISSING" };
    }
  };
}

const onboardingStatusSchema = z.object({
  status: z.enum(["invited", "profile_submitted", "under_review", "active", "paused", "rejected"]),
  serviceStatus: z.enum(["available", "busy", "offline", "paused"]),
  availabilityConsent: z.boolean().optional()
});

const expertProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  mobileMasked: z.string(),
  hospital: z.string(),
  department: z.string(),
  title: z.string(),
  specialties: z.array(z.string()),
  hometownTag: z.string().optional(),
  licenseNoMasked: z.string().optional(),
  status: onboardingStatusSchema.shape.status,
  availableSlots: z.array(z.string()),
  serviceStatus: onboardingStatusSchema.shape.serviceStatus
});

const expertInvitationSchema = z.object({
  id: z.string(),
  inviteCode: z.string(),
  expertId: z.string(),
  expertName: z.string(),
  mobileMasked: z.string(),
  source: z.string(),
  status: z.enum(["created", "sent", "claimed", "expired", "cancelled"]),
  expiresAt: z.string()
});

const claimInvitationResponseSchema = z.object({
  invitation: expertInvitationSchema,
  expert: expertProfileSchema
});
