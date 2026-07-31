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

  it("accepts a verification-code credential and rejects invalid credentials", async () => {
    const memberClient = createMemberClient();
    memberClient.authenticate.mockResolvedValueOnce({ ok: false, status: 401, errorCode: "MEMBER_CREDENTIAL_INVALID" });
    const app = buildServer(createRepository(), { memberClient } as never);

    try {
      const rejected = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", verificationCode: "000000" }
      });
      expect(rejected.statusCode).toBe(401);
      expect(rejected.json()).toMatchObject({ code: "MEMBER_CREDENTIAL_INVALID" });

      const accepted = await app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { mobile: "13912345678", verificationCode: "123456" }
      });
      expect(accepted.statusCode).toBe(200);
      expect(memberClient.authenticate).toHaveBeenLastCalledWith({
        role: "expert",
        mobile: "13912345678",
        verificationCode: "123456"
      });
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
});

function createMemberClient(overrides: { status?: string; roleType?: string } = {}) {
  const member = {
    memberId: "expert-member-001",
    name: "张五",
    mobile: "13912345678",
    hospital: "蒙城县人民医院",
    department: "心内科",
    title: "主任医师",
    status: overrides.status ?? "active",
    roleType: overrides.roleType ?? "expert"
  };
  return {
    authenticate: vi.fn().mockResolvedValue({ ok: true, status: 200, data: member }),
    getStatus: vi.fn().mockResolvedValue({ ok: true, status: 200, data: member })
  };
}
