import { z } from "zod";

export interface ExpertMember {
  memberId: string;
  name: string;
  mobile: string;
  hospital: string;
  department: string;
  title: string;
  status: "pending" | "active" | "inactive" | "left" | "paused";
  roleType: string;
  onboardingStatus?: ExpertProfileOnboardingStatus | undefined;
  serviceStatus?: "available" | "busy" | "offline" | "paused" | undefined;
  availabilityConsent?: boolean | undefined;
  specialties?: string[] | undefined;
  availableSlots?: string[] | undefined;
}

type ExpertProfileOnboardingStatus = "invited" | "profile_submitted" | "under_review" | "active" | "paused" | "rejected";

export interface MemberClientResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  errorCode?: string;
}

export interface MemberClient {
  authenticate(input: { role: "expert"; mobile: string; password: string }): Promise<MemberClientResult<ExpertMember>>;
  getStatus(input: { role: "expert"; memberId: string; mobile?: string }): Promise<MemberClientResult<ExpertMember>>;
}

const memberSchema = z.object({
  memberId: z.string(),
  name: z.string(),
  mobile: z.string(),
  hospital: z.string(),
  department: z.string(),
  title: z.string(),
  status: z.enum(["pending", "active", "inactive", "left", "paused"]),
  roleType: z.string(),
  onboardingStatus: z.enum(["invited", "profile_submitted", "under_review", "active", "paused", "rejected"]).optional(),
  serviceStatus: z.enum(["available", "busy", "offline", "paused"]).optional(),
  availabilityConsent: z.boolean().optional(),
  specialties: z.array(z.string()).optional(),
  availableSlots: z.array(z.string()).optional()
});

const memberResponseSchema = z.union([memberSchema, z.object({ member: memberSchema })]).transform((value) =>
  "member" in value ? value.member : value
);

export function createMemberClient(options: { baseUrl?: string | undefined; internalServiceToken?: string | undefined }): MemberClient {
  if (!options.baseUrl || !options.internalServiceToken) {
    return unavailableMemberClient();
  }
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const headers = { "content-type": "application/json", "x-internal-service-token": options.internalServiceToken };
  return {
    authenticate: (input) => postMember(`${baseUrl}/api/internal/members/verify`, headers, input),
    getStatus: (input) => postMember(`${baseUrl}/api/internal/members/status`, headers, input)
  };
}

async function postMember(url: string, headers: Record<string, string>, body: unknown): Promise<MemberClientResult<ExpertMember>> {
  try {
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
    if (!response.ok) {
      return { ok: false, status: response.status, errorCode: (await readErrorCode(response)) ?? "ADMIN_MEMBER_REJECTED" };
    }
    const parsed = memberResponseSchema.safeParse(await response.json());
    return parsed.success
      ? { ok: true, status: response.status, data: parsed.data }
      : { ok: false, status: 502, errorCode: "ADMIN_MEMBER_INVALID_RESPONSE" };
  } catch {
    return { ok: false, status: 503, errorCode: "ADMIN_MEMBER_UNAVAILABLE" };
  }
}

async function readErrorCode(response: Response): Promise<string | undefined> {
  try {
    const value = z.object({ code: z.string().optional() }).safeParse(await response.json());
    return value.success ? value.data.code : undefined;
  } catch {
    return undefined;
  }
}

function unavailableMemberClient(): MemberClient {
  return {
    async authenticate() {
      return { ok: false, status: 503, errorCode: "ADMIN_MEMBER_CONFIG_MISSING" };
    },
    async getStatus() {
      return { ok: false, status: 503, errorCode: "ADMIN_MEMBER_CONFIG_MISSING" };
    }
  };
}
