import { describe, expect, it } from "vitest";
import { buildServer } from "../server/src/app";
import type { DoctorClient } from "../server/src/integrations/doctor-client";
import { createRepository } from "../server/src/repositories/memory";
import { buildTestServer } from "./helpers/app";

describe("expert backend API", () => {
  it("requires the expert session token before returning the case queue", async () => {
    const repository = createRepository();
    const app = buildServer(repository, { requireSessionAuth: true });

    const anonymous = await app.inject({ method: "GET", url: "/api/cases" });
    const authenticated = await app.inject({
      method: "GET",
      url: "/api/cases",
      headers: { authorization: `Bearer ${repository.session.token}` }
    });

    expect(anonymous.statusCode).toBe(401);
    expect(anonymous.json()).toMatchObject({ code: "EXPERT_SESSION_REQUIRED" });
    expect(authenticated.statusCode).toBe(200);

    await app.close();
  });

  it("accepts a doctor delivery with an internal token without an expert user session", async () => {
    const repository = createRepository({ seedCases: [] });
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      requireSessionAuth: true
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: {
        "x-internal-service-token": "test-internal-token",
        "x-idempotency-key": "internal-delivery-without-user-session"
      },
      payload: {
        invitationId: "internal-invite-001",
        caseId: "internal-case-001",
        caseNo: "S5-EXPERT-INTERNAL-001",
        expertId: repository.session.expert.id,
        priority: "normal",
        patient: { name: "S5脱敏患者", gender: "未知", age: 45 },
        chiefComplaint: "S5 专家邀约投递验证",
        consultationPurpose: "验证内部服务鉴权边界",
        attachments: [],
        invitedAt: "2026-07-28T12:10:00.000Z"
      }
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ caseId: "internal-case-001", status: "queued" });

    await app.close();
  });

  it("returns the expert session and doctor-pushed invite queue", async () => {
    const app = buildTestServer();
    const me = await app.inject({ method: "GET", url: "/api/auth/me" });
    const cases = await app.inject({ method: "GET", url: "/api/cases?status=expert_invited" });

    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      role: "expert",
      expert: { status: "active", serviceStatus: "available" }
    });

    expect(cases.statusCode).toBe(200);
    expect(cases.json()).toMatchObject({
      items: [
        {
          status: "expert_invited",
          patient: { gender: "男" },
          requiredAttachmentTypes: ["consultation_consent"]
        }
      ]
    });

    await app.close();
  });

  it("supports expert pre-review and appointment confirmation without meeting fields", async () => {
    const repository = createRepository();
    const app = buildTestServer(repository, { doctorClient: localSuccessDoctorClient });

    const accept = await app.inject({ method: "POST", url: "/api/cases/case-1001/accept" });
    expect(accept.statusCode).toBe(200);
    expect(accept.json()).toMatchObject({ status: "expert_accepted" });

    const proposal = {
      proposalId: "proposal-server-001",
      scheduledAt: "2026-07-24T09:30:00+08:00",
      preparationNote: "请医生准备血压和用药记录"
    };
    const caseIndex = repository.cases.findIndex((item) => item.id === "case-1001");
    repository.cases[caseIndex] = { ...repository.cases[caseIndex]!, appointmentProposal: proposal };

    const appointment = await app.inject({
      method: "POST",
      url: "/api/cases/case-1001/appointment",
      payload: {
        proposalId: proposal.proposalId,
        scheduledAt: proposal.scheduledAt,
        preparationNote: proposal.preparationNote
      }
    });

    expect(appointment.statusCode).toBe(200);
    expect(appointment.json()).toMatchObject({
      status: "scheduled",
      appointment: {
        proposalId: proposal.proposalId,
        scheduledAt: proposal.scheduledAt,
        preparationNote: proposal.preparationNote
      }
    });
    expect(JSON.stringify(appointment.json())).not.toMatch(/meeting|video|TRTC|会议链接|会议号/i);

    await app.close();
  });
});

const localSuccessDoctorClient: DoctorClient = {
  async sendExpertAction() {
    return { ok: true, status: 200 };
  },
  async getCase() {
    return undefined;
  },
  async listCases() {
    return [];
  }
};
