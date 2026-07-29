import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExpertActionCallback } from "../server/src/domain/contracts";
import { createDoctorClient } from "../server/src/integrations/doctor-client";
import { makeCase } from "./helpers/cases";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("doctor client callback contract", () => {
  it("rejects successful callback responses that omit required contract fields", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({ case: makeCase({ id: "case-invalid-body" }) })) as typeof fetch;
    const client = createDoctorClient({
      baseUrl: "http://doctor.local",
      internalServiceToken: "test-internal-token"
    });

    const result = await client.sendExpertAction(
      "case-invalid-body",
      actionCallback("case-invalid-body"),
      "action-key-invalid-body"
    );

    expect(result).toMatchObject({
      ok: false,
      status: 502,
      errorCode: "DOCTOR_API_INVALID_RESPONSE"
    });
  });

  it("rejects successful callback responses whose case id does not match the action case", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        case: makeCase({ id: "case-other" }),
        timelineItem: {
          id: "tl-doctor-1",
          status: "expert_accepted",
          label: "专家已接受邀约",
          actorRole: "expert",
          actorName: "王明远",
          at: "2026-07-24T10:00:00+08:00"
        },
        duplicate: false
      })
    ) as typeof fetch;
    const client = createDoctorClient({
      baseUrl: "http://doctor.local",
      internalServiceToken: "test-internal-token"
    });

    const result = await client.sendExpertAction(
      "case-expected",
      actionCallback("case-expected"),
      "action-key-id-mismatch"
    );

    expect(result).toMatchObject({
      ok: false,
      status: 502,
      errorCode: "DOCTOR_API_INVALID_RESPONSE"
    });
  });

  it("preserves doctor appointment business errors for the expert API to translate", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ code: "APPOINTMENT_PROPOSAL_EXPIRED", message: "预约提议已变更" }), {
        status: 409,
        headers: { "content-type": "application/json" }
      })
    ) as typeof fetch;
    const client = createDoctorClient({
      baseUrl: "http://doctor.local",
      internalServiceToken: "test-internal-token"
    });

    const result = await client.sendExpertAction(
      "case-proposal-expired",
      actionCallback("case-proposal-expired"),
      "action-key-proposal-expired"
    );

    expect(result).toMatchObject({
      ok: false,
      status: 409,
      errorCode: "APPOINTMENT_PROPOSAL_EXPIRED",
      errorMessage: "预约提议已变更"
    });
  });
});

function actionCallback(caseId: string): ExpertActionCallback {
  return {
    actionId: `action-${caseId}`,
    expertId: "expert-001",
    type: "accept",
    occurredAt: "2026-07-24T10:00:00+08:00"
  };
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json"
    }
  });
}
