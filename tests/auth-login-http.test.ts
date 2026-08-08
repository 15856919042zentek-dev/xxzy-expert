import { describe, expect, it, vi } from "vitest";
import { buildServer } from "../server/src/app";
import { createRepository } from "../server/src/repositories/memory";

describe("expert mobile authentication", () => {
  it("creates a token-scoped session for an active expert using a password", async () => {
    const memberClient = createMemberClient();
    const app = buildServer(createRepository(), { memberClient } as never);

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });

      expect(login.statusCode).toBe(200);
      expect(login.json()).toMatchObject({
        role: "expert",
        token: expect.any(String),
        expert: { id: "expert-member-001", name: "张五", status: "active" }
      });
      expect(memberClient.authenticate).toHaveBeenCalledWith({
        role: "expert",
        mobile: "13912345678",
        password: "valid-password"
      });

      const me = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: `Bearer ${login.json().token}` }
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ expert: { id: "expert-member-001", name: "张五" } });
    } finally {
      await app.close();
    }
  });

  it("allows a pending expert to log in only to complete first-login onboarding", async () => {
    const memberClient = createMemberClient({ status: "pending", onboardingStatus: "invited", serviceStatus: "offline", availabilityConsent: false });
    const app = buildServer(createRepository(), { memberClient } as never);

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });

      expect(login.statusCode).toBe(200);
      expect(login.json()).toMatchObject({
        role: "expert",
        expert: { id: "expert-member-001", status: "invited", serviceStatus: "offline" }
      });

      const accept = await app.inject({
        method: "POST",
        url: "/api/cases/case-1001/accept",
        headers: { authorization: `Bearer ${login.json().token}` },
        payload: {}
      });
      expect(accept.statusCode).toBe(403);
      expect(accept.json()).toMatchObject({ code: "EXPERT_MEMBER_INACTIVE" });
    } finally {
      await app.close();
    }
  });

  it("rejects verification-code credentials because Alpha only supports passwords", async () => {
    const memberClient = createMemberClient();
    const app = buildServer(createRepository(), { memberClient } as never);

    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", verificationCode: "123456" }
      });
      expect(response.statusCode).toBe(400);
      expect(memberClient.authenticate).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it.each([
    ["inactive", "expert", 403, "EXPERT_MEMBER_INACTIVE"],
    ["left", "expert", 403, "EXPERT_MEMBER_INACTIVE"],
    ["paused", "expert", 403, "EXPERT_MEMBER_INACTIVE"],
    ["active", "doctor", 403, "EXPERT_MEMBER_ROLE_MISMATCH"]
  ])("refuses %s or mismatched members", async (status, roleType, expectedStatus, code) => {
    const memberClient = createMemberClient({ status, roleType });
    const app = buildServer(createRepository(), { memberClient } as never);

    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });
      expect(response.statusCode).toBe(expectedStatus);
      expect(response.json()).toMatchObject({ code });
    } finally {
      await app.close();
    }
  });

  it("reports an unavailable member service and rejects unknown session tokens", async () => {
    const unavailable = {
      authenticate: vi.fn().mockResolvedValue({ ok: false, status: 503, errorCode: "ADMIN_MEMBER_UNAVAILABLE" }),
      getStatus: vi.fn()
    };
    const app = buildServer(createRepository(), { memberClient: unavailable } as never);

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });
      expect(login.statusCode).toBe(503);
      expect(login.json()).toMatchObject({ code: "ADMIN_MEMBER_UNAVAILABLE" });

      const me = await app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { authorization: "Bearer invalid-token" }
      });
      expect(me.statusCode).toBe(401);
      expect(me.json()).toMatchObject({ code: "EXPERT_SESSION_REQUIRED" });
    } finally {
      await app.close();
    }
  });

  it("deprecates the legacy WeChat login endpoint without issuing the seed session", async () => {
    const app = buildServer(createRepository());
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/wechat-login",
        payload: { code: "legacy-wechat-code" }
      });
      expect(response.statusCode).toBe(410);
      expect(response.json()).toMatchObject({ code: "WECHAT_LOGIN_DEPRECATED" });
    } finally {
      await app.close();
    }
  });

  it("rechecks member status before accepting an invitation", async () => {
    const repository = createRepository();
    repository.cases[0]!.invitedExpertId = "expert-member-001";
    const memberClient = createMemberClient();
    memberClient.getStatus.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        memberId: "expert-member-001",
        name: "张五",
        mobile: "13912345678",
        hospital: "蒙城县人民医院",
        department: "心内科",
        title: "主任医师",
        status: "paused",
        roleType: "expert"
      }
    });
    const app = buildServer(repository, { memberClient, requireMemberValidation: true } as never);

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });
      const accept = await app.inject({
        method: "POST",
        url: "/api/cases/case-1001/accept",
        headers: { authorization: `Bearer ${login.json().token}` },
        payload: {}
      });

      expect(accept.statusCode).toBe(403);
      expect(accept.json()).toMatchObject({ code: "EXPERT_MEMBER_INACTIVE" });
      expect(repository.cases[0]).toMatchObject({ status: "expert_invited" });
    } finally {
      await app.close();
    }
  });

  it("refreshes a pending first-login session after approval before accepting an invitation", async () => {
    const repository = createRepository();
    repository.cases[0]!.invitedExpertId = "expert-member-001";
    const memberClient = createMemberClient({ status: "pending", onboardingStatus: "profile_submitted", serviceStatus: "offline", availabilityConsent: true });
    memberClient.getStatus.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        memberId: "expert-member-001",
        name: "张五",
        mobile: "13912345678",
        hospital: "蒙城县人民医院",
        department: "心内科",
        title: "主任医师",
        status: "active",
        roleType: "expert",
        onboardingStatus: "active",
        serviceStatus: "available",
        availabilityConsent: true
      }
    });
    const doctorClient = {
      sendExpertAction: vi.fn().mockResolvedValue({ ok: true, status: 200 }),
      getCase: vi.fn(),
      listCases: vi.fn()
    };
    const app = buildServer(repository, { memberClient, doctorClient, requireMemberValidation: true } as never);

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });
      expect(login.statusCode).toBe(200);

      const accept = await app.inject({
        method: "POST",
        url: "/api/cases/case-1001/accept",
        headers: { authorization: `Bearer ${login.json().token}`, "x-idempotency-key": "post-approval-accept" },
        payload: {}
      });

      expect(accept.statusCode).toBe(200);
      expect(memberClient.getStatus).toHaveBeenCalledWith({ role: "expert", memberId: "expert-member-001", mobile: "13912345678" });
      expect(accept.json()).toMatchObject({ status: "expert_accepted" });
    } finally {
      await app.close();
    }
  });

  it("keeps an invited offline expert out of consultation actions", async () => {
    const repository = createRepository();
    repository.cases[0]!.invitedExpertId = "expert-member-001";
    const memberClient = createMemberClient({ onboardingStatus: "invited", serviceStatus: "offline", availabilityConsent: false });
    const app = buildServer(repository, { memberClient, requireMemberValidation: true } as never);

    try {
      const login = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", password: "valid-password" }
      });
      expect(login.statusCode).toBe(200);
      expect(login.json()).toMatchObject({ expert: { status: "invited", serviceStatus: "offline", availabilityConsent: false } });

      const workbench = await app.inject({
        method: "GET",
        url: "/api/workbench",
        headers: { authorization: `Bearer ${login.json().token}` }
      });
      expect(workbench.statusCode).toBe(200);
      expect(workbench.json()).toMatchObject({ onboardingRequired: true, expert: { serviceStatus: "offline" } });

      const accept = await app.inject({
        method: "POST",
        url: "/api/cases/case-1001/accept",
        headers: { authorization: `Bearer ${login.json().token}` },
        payload: {}
      });
      expect(accept.statusCode).toBe(403);
      expect(accept.json()).toMatchObject({ code: "EXPERT_AVAILABILITY_REQUIRED" });
    } finally {
      await app.close();
    }
  });

  it("requires availability consent when submitting the first-login profile", async () => {
    const repository = createRepository();
    const adminClient = { submitOnboardingProfile: vi.fn(), claimInvitation: vi.fn(), getOnboardingStatus: vi.fn() };
    const app = buildServer(repository, { adminClient } as never);
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/experts/expert-001/profile",
        headers: { authorization: "Bearer dev-expert-session-token" },
        payload: { hospital: "医院", department: "科室", title: "职称", specialties: ["专长"], availableSlots: [] }
      });
      expect(response.statusCode).toBe(400);
      expect(adminClient.submitOnboardingProfile).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });
});

function createMemberClient(overrides: { status?: string; roleType?: string; onboardingStatus?: string; serviceStatus?: string; availabilityConsent?: boolean } = {}) {
  const member = {
    memberId: "expert-member-001",
    name: "张五",
    mobile: "13912345678",
    hospital: "蒙城县人民医院",
    department: "心内科",
    title: "主任医师",
    status: overrides.status ?? "active",
    roleType: overrides.roleType ?? "expert",
    ...(overrides.onboardingStatus ? { onboardingStatus: overrides.onboardingStatus } : {}),
    ...(overrides.serviceStatus ? { serviceStatus: overrides.serviceStatus } : {}),
    ...(overrides.availabilityConsent === undefined ? {} : { availabilityConsent: overrides.availabilityConsent })
  };
  return {
    authenticate: vi.fn().mockResolvedValue({ ok: true, status: 200, data: member }),
    getStatus: vi.fn().mockResolvedValue({ ok: true, status: 200, data: member })
  };
}
