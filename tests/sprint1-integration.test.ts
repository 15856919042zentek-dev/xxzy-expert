import { describe, expect, it } from "vitest";
import { buildTestServer as buildServer } from "./helpers/app";
import type { DoctorClient } from "../server/src/integrations/doctor-client";
import { createRepository } from "../server/src/repositories/memory";
import { makeCase } from "./helpers/cases";

const internalHeaders = {
  "x-internal-service-token": "test-internal-token",
  "x-idempotency-key": "invite-key-001"
};

describe("Sprint 1 expert integration API", () => {
  it("uses expert-001 for the local session and seeded expert queue", async () => {
    const app = buildServer(createRepository(), {
      doctorClient: successfulDoctorClient()
    });

    const me = await app.inject({ method: "GET", url: "/api/auth/me" });
    const workbench = await app.inject({ method: "GET", url: "/api/workbench" });

    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      expert: { id: "expert-001" }
    });
    expect(workbench.json().pendingInvites).toContainEqual(expect.objectContaining({ invitedExpertId: "expert-001" }));

    await app.close();
  });

  it("rejects internal invitation delivery without service token", async () => {
    const app = buildServer(createRepository(), { internalServiceToken: "test-internal-token" });

    const response = await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: {
        "x-idempotency-key": "missing-token-key"
      },
      payload: invitationPayload()
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INTERNAL_TOKEN_INVALID" });

    await app.close();
  });

  it("stores doctor delivered invitations idempotently in the pending queue", async () => {
    const repository = createRepository({ seedCases: [] });
    const app = buildServer(repository, { internalServiceToken: "test-internal-token" });

    const first = await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: internalHeaders,
      payload: invitationPayload({ caseId: "doctor-case-77", invitationId: "doctor-invite-77" })
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: internalHeaders,
      payload: invitationPayload({ caseId: "doctor-case-77", invitationId: "doctor-invite-77" })
    });
    const cases = await app.inject({ method: "GET", url: "/api/cases?status=expert_invited" });

    expect(first.statusCode).toBe(201);
    expect(first.json()).toEqual({
      queueItemId: "queue-doctor-invite-77",
      caseId: "doctor-case-77",
      status: "queued"
    });
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({
      queueItemId: "queue-doctor-invite-77",
      caseId: "doctor-case-77",
      status: "duplicate"
    });
    expect(cases.json().items).toHaveLength(1);

    await app.close();
  });

  it("restores a case to the pending queue when the doctor resubmits after more information", async () => {
    const repository = createRepository({ seedCases: [] });
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      doctorClient: successfulDoctorClient()
    });
    const initialDelivery = invitationPayload({ caseId: "doctor-case-resubmit", invitationId: "doctor-invite-initial" });

    await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: { ...internalHeaders, "x-idempotency-key": "invite-initial-key" },
      payload: initialDelivery
    });
    repository.cases[0]!.status = "needs_more_info";

    const resubmitted = await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: { ...internalHeaders, "x-idempotency-key": "invite-resubmit-key" },
      payload: invitationPayload({
        caseId: "doctor-case-resubmit",
        invitationId: "doctor-invite-resubmit",
        attachments: [
          ...initialDelivery.attachments,
          {
            id: "att-lab-resubmit",
            type: "lab_report",
            name: "补充化验单.pdf",
            uploadedBy: "doctor-9",
            uploadedAt: "2026-07-24T10:00:00+08:00"
          }
        ]
      })
    });
    const accepted = await app.inject({ method: "POST", url: "/api/cases/doctor-case-resubmit/accept" });

    expect(resubmitted.statusCode).toBe(201);
    expect(repository.cases.find((item) => item.id === "doctor-case-resubmit")).toMatchObject({
      status: "expert_invited"
    });
    expect(accepted.statusCode).toBe(200);

    await app.close();
  });

  it("rejects doctor delivered invitations for a different expert id without queueing them", async () => {
    const repository = createRepository({ seedCases: [] });
    const app = buildServer(repository, { internalServiceToken: "test-internal-token" });

    const response = await app.inject({
      method: "POST",
      url: "/api/internal/invitations",
      headers: internalHeaders,
      payload: invitationPayload({
        caseId: "doctor-case-wrong-expert",
        invitationId: "doctor-invite-wrong-expert",
        expertId: "expert-other"
      })
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: "EXPERT_ID_MISMATCH" });
    expect(repository.invitationReceipts).toHaveLength(0);
    expect(repository.cases).toHaveLength(0);

    await app.close();
  });

  it("writes back matching expert-001 actions before updating the local queue", async () => {
    const repository = createRepository();
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      doctorClient: {
        async sendExpertAction(caseId, callback) {
          expect(caseId).toBe("case-1001");
          expect(callback.expertId).toBe("expert-001");
          return {
            ok: true,
            status: 200,
            case: makeCase({
              id: caseId,
              status: "expert_accepted",
              invitedExpertId: "expert-001",
              acceptedExpertId: "expert-001"
            }),
            timelineItem: {
              id: "tl-doctor-accept-1",
              status: "expert_accepted",
              label: "专家已接受邀约",
              actorRole: "expert",
              actorName: "王明远",
              at: "2026-07-24T10:00:00+08:00"
            },
            duplicate: false
          };
        },
        async getCase(caseId) {
          return repository.cases.find((item) => item.id === caseId);
        },
        async listCases() {
          return repository.cases;
        }
      }
    });

    const response = await app.inject({ method: "POST", url: "/api/cases/case-1001/accept" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "expert_accepted", acceptedExpertId: "expert-001" });
    expect(response.json()).toMatchObject({
      doctorResult: {
        case: {
          id: "case-1001",
          status: "expert_accepted",
          acceptedExpertId: "expert-001"
        },
        timelineItem: {
          id: "tl-doctor-accept-1",
          status: "expert_accepted"
        },
        duplicate: false
      }
    });
    expect(repository.cases.find((item) => item.id === "case-1001")).toMatchObject({
      status: "expert_accepted",
      acceptedExpertId: "expert-001"
    });

    await app.close();
  });

  it("replays an accepted expert action without calling the doctor service again", async () => {
    const repository = createRepository({ seedCases: [makeCase({ id: "case-action-replay" })] });
    let callbacks = 0;
    const app = buildServer(repository, {
      doctorClient: {
        async sendExpertAction(caseId) {
          callbacks += 1;
          return {
            ok: true,
            status: 200,
            case: makeCase({
              id: caseId,
              status: "expert_accepted",
              invitedExpertId: "expert-001",
              acceptedExpertId: "expert-001"
            }),
            timelineItem: {
              id: "tl-action-replay",
              status: "expert_accepted",
              label: "专家已接受邀约",
              actorRole: "expert",
              actorName: "王明远",
              at: "2026-07-24T10:00:00+08:00"
            },
            duplicate: false
          };
        },
        async getCase(caseId) {
          return repository.cases.find((item) => item.id === caseId);
        },
        async listCases() {
          return repository.cases;
        }
      }
    });
    const headers = { "x-idempotency-key": "expert-accept-replay-key" };

    const first = await app.inject({ method: "POST", url: "/api/cases/case-action-replay/accept", headers });
    const replayed = await app.inject({ method: "POST", url: "/api/cases/case-action-replay/accept", headers });

    expect(first.statusCode).toBe(200);
    expect(replayed.statusCode).toBe(200);
    expect(replayed.json()).toMatchObject({
      id: "case-action-replay",
      status: "expert_accepted",
      doctorResult: { duplicate: true }
    });
    expect(callbacks).toBe(1);

    await app.close();
  });

  it("does not update local queue state when doctor action callback fails", async () => {
    const repository = createRepository({ seedCases: [makeCase({ id: "case-callback-fail" })] });
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      doctorClient: {
        async sendExpertAction() {
          return { ok: false, status: 503, errorCode: "DOCTOR_API_UNAVAILABLE" };
        },
        async getCase(caseId) {
          return repository.cases.find((item) => item.id === caseId);
        },
        async listCases() {
          return repository.cases;
        }
      }
    });

    const response = await app.inject({ method: "POST", url: "/api/cases/case-callback-fail/accept" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: "DOCTOR_CALLBACK_UNAVAILABLE" });
    expect(repository.cases.find((item) => item.id === "case-callback-fail")?.status).toBe("expert_invited");

    await app.close();
  });

  it("uses doctor controlled detail API for case details when available", async () => {
    const repository = createRepository({
      seedCases: [
        makeCase({
          id: "case-doctor-detail",
          chiefComplaint: "本端队列摘要"
        })
      ]
    });
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      doctorClient: {
        async sendExpertAction() {
          return { ok: true, status: 200 };
        },
        async getCase(caseId) {
          return makeCase({
            id: caseId,
            chiefComplaint: "医生端受控详情",
            localOrgName: "医生端接口返回机构"
          });
        },
        async listCases() {
          return repository.cases;
        }
      }
    });

    const response = await app.inject({ method: "GET", url: "/api/cases/case-doctor-detail" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      id: "case-doctor-detail",
      chiefComplaint: "医生端受控详情",
      localOrgName: "医生端接口返回机构"
    });

    await app.close();
  });

  it("returns 503 and keeps the queue unchanged when doctor API base URL is missing", async () => {
    const repository = createRepository({ seedCases: [makeCase({ id: "case-missing-base-url" })] });
    const app = withEnv({ DOCTOR_API_BASE_URL: undefined, X_INTERNAL_SERVICE_TOKEN: "test-internal-token" }, () =>
      buildServer(repository)
    );

    const response = await app.inject({ method: "POST", url: "/api/cases/case-missing-base-url/accept" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: "DOCTOR_CALLBACK_UNAVAILABLE" });
    expect(repository.cases.find((item) => item.id === "case-missing-base-url")?.status).toBe("expert_invited");

    await app.close();
  });

  it("returns 503 and keeps the queue unchanged when the internal service token is missing", async () => {
    const repository = createRepository({ seedCases: [makeCase({ id: "case-missing-token" })] });
    const app = withEnv({ DOCTOR_API_BASE_URL: "http://127.0.0.1:4101", X_INTERNAL_SERVICE_TOKEN: undefined }, () =>
      buildServer(repository)
    );

    const response = await app.inject({ method: "POST", url: "/api/cases/case-missing-token/accept" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: "DOCTOR_CALLBACK_UNAVAILABLE" });
    expect(repository.cases.find((item) => item.id === "case-missing-token")?.status).toBe("expert_invited");

    await app.close();
  });
});

function invitationPayload(overrides: Partial<ReturnType<typeof invitationPayload>> = {}) {
  return {
    invitationId: "doctor-invite-1001",
    caseId: "doctor-case-1001",
    caseNo: "MC-QY-20260724-1001",
    expertId: "expert-001",
    priority: "urgent" as const,
    patient: {
      name: "赵某",
      gender: "男" as const,
      age: 62,
      phoneMasked: "136****9988",
      pastHistory: "高血压病史"
    },
    chiefComplaint: "胸闷伴头晕 2 天。",
    consultationPurpose: "请专家协助评估后续处置建议。",
    attachments: [
      {
        id: "att-consent-1001",
        type: "consultation_consent" as const,
        name: "会诊同意书.pdf",
        uploadedBy: "doctor-9",
        uploadedAt: "2026-07-24T09:00:00+08:00"
      }
    ],
    invitedAt: "2026-07-24T09:15:00+08:00",
    ...overrides
  };
}

function successfulDoctorClient(): DoctorClient {
  return {
    async sendExpertAction(caseId, _callback) {
      return { ok: true, status: 200, case: makeCase({ id: caseId }) };
    },
    async getCase(caseId) {
      return makeCase({ id: caseId });
    },
    async listCases() {
      return [];
    }
  };
}

function withEnv<T>(values: Record<string, string | undefined>, callback: () => T): T {
  const original = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  try {
    return callback();
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}
