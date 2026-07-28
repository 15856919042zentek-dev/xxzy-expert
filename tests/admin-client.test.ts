import { afterEach, describe, expect, it, vi } from "vitest";
import { createAdminClient } from "../server/src/integrations/admin-client";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("admin client invitation contract", () => {
  it("retains the stable expert id from a claimed invitation response", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        invitation: {
          id: "admin-invite-001",
          inviteCode: "QYXY-2026",
          expertId: "expert-001",
          expertName: "王明远",
          mobileMasked: "139****5678",
          source: "运营端入驻邀约",
          status: "claimed",
          expiresAt: "2026-08-31T23:59:59+08:00"
        },
        expert: expertProfile()
      })
    ) as typeof fetch;

    const client = createAdminClient({
      baseUrl: "http://admin.local",
      internalServiceToken: "test-internal-token"
    });
    const result = await client.claimInvitation("QYXY-2026", "expert-001", "claim-key-001");

    expect(result).toMatchObject({
      ok: true,
      data: {
        invitation: { expertId: "expert-001", status: "claimed" },
        expert: { id: "expert-001" }
      }
    });
  });
});

function expertProfile() {
  return {
    id: "expert-001",
    name: "王明远",
    mobileMasked: "139****5678",
    hospital: "安徽省中医院",
    department: "内分泌科",
    title: "主任医师",
    specialties: ["糖尿病"],
    status: "invited",
    availableSlots: [],
    serviceStatus: "offline"
  };
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
}
