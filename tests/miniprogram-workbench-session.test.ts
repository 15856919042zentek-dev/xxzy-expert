import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getWorkbench: vi.fn() }));
vi.mock("../miniprogram/services/api", () => api);

type WorkbenchPage = { data: Record<string, unknown>; bootstrap?: () => Promise<void> };
let workbenchPage: WorkbenchPage;
let reLaunch: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  (globalThis as typeof globalThis & { Page: (page: WorkbenchPage) => void }).Page = (page) => {
    workbenchPage = page;
  };
  await import("../miniprogram/pages/workbench/index");
});

beforeEach(() => {
  reLaunch = vi.fn();
  (globalThis as typeof globalThis & { wx: { getStorageSync: () => string; reLaunch: typeof reLaunch } }).wx = {
    getStorageSync: () => "",
    reLaunch
  };
});

describe("workbench session gate", () => {
  it("redirects an unauthenticated expert to the mobile login page", async () => {
    const page = {
      data: { loading: false, error: "" },
      setData(values: Record<string, unknown>) {
        Object.assign(this.data, values);
      }
    };
    await workbenchPage.bootstrap?.call(page);
    expect(reLaunch).toHaveBeenCalledWith({ url: "/pages/login/index" });
    expect(api.getWorkbench).not.toHaveBeenCalled();
  });
});
