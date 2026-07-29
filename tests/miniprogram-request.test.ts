import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type RequestOptions = {
  data?: unknown;
  header?: Record<string, string>;
  method?: string;
  success?: (response: { statusCode: number; data: unknown }) => void;
};

let acceptCase: (caseId: string) => Promise<unknown>;
let requestSpy: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  ({ acceptCase } = await import("../miniprogram/services/api"));
});

beforeEach(() => {
  requestSpy = vi.fn((options: RequestOptions) => {
    options.success?.({ statusCode: 200, data: { id: "case-accept", status: "expert_accepted" } });
  });

  const runtime = globalThis as typeof globalThis & {
    getApp: () => { globalData: { apiBaseUrl: string } };
    wx: { getStorageSync: (key: string) => string; request: typeof requestSpy };
  };
  runtime.getApp = () => ({ globalData: { apiBaseUrl: "http://127.0.0.1:4102" } });
  runtime.wx = {
    getStorageSync: () => "expert-session-token",
    request: requestSpy
  };
});

describe("mini-program JSON POST requests", () => {
  it("sends an explicit JSON object when accepting an invitation", async () => {
    await acceptCase("case-accept");

    expect(requestSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        data: {},
        header: expect.objectContaining({ "content-type": "application/json" })
      })
    );
  });
});
