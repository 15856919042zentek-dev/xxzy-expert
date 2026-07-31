import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemberClient } from "../server/src/integrations/member-client";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("operator member adapter", () => {
  it("sends expert credentials through the centralized internal member endpoint", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse({ member: expertMember() })) as typeof fetch;
    const client = createMemberClient({ baseUrl: "http://admin.local", internalServiceToken: "internal-test-token" });

    const result = await client.authenticate({ role: "expert", mobile: "13912345678", password: "valid-password" });

    expect(result).toMatchObject({ ok: true, data: { memberId: "expert-member-001", status: "active", roleType: "expert" } });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://admin.local/api/internal/members/verify",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-internal-service-token": "internal-test-token" }),
        body: JSON.stringify({ role: "expert", mobile: "13912345678", password: "valid-password" })
      })
    );
  });
});

function expertMember() {
  return {
    memberId: "expert-member-001",
    name: "张五",
    mobile: "13912345678",
    hospital: "蒙城县人民医院",
    department: "心内科",
    title: "主任医师",
    status: "active",
    roleType: "expert"
  };
}

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}
