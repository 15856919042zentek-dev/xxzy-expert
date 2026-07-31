import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ login: vi.fn() }));

vi.mock("../miniprogram/services/api", () => api);

type LoginPage = {
  data: Record<string, unknown>;
  onFieldInput?: (event: WechatMiniprogram.Input) => void;
  changeMode?: (event: WechatMiniprogram.BaseEvent) => void;
  submit?: () => Promise<void>;
};

let loginPage: LoginPage;
let showToast: ReturnType<typeof vi.fn>;
let setStorageSync: ReturnType<typeof vi.fn>;
let switchTab: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  (globalThis as typeof globalThis & { Page: (page: LoginPage) => void }).Page = (page) => {
    loginPage = page;
  };
  await import("../miniprogram/pages/login/index");
});

beforeEach(() => {
  api.login.mockReset();
  showToast = vi.fn();
  setStorageSync = vi.fn();
  switchTab = vi.fn();
  (globalThis as typeof globalThis & {
    wx: { showToast: typeof showToast; setStorageSync: typeof setStorageSync; switchTab: typeof switchTab };
  }).wx = { showToast, setStorageSync, switchTab };
});

describe("expert mobile login page", () => {
  it("stores the issued token and enters the workbench after password login", async () => {
    const page = createPageContext({ mobile: "13912345678", password: "valid-password" });
    api.login.mockResolvedValue({ token: "expert-session-token" });

    await loginPage.submit?.call(page);

    expect(api.login).toHaveBeenCalledWith({ mobile: "13912345678", password: "valid-password" });
    expect(setStorageSync).toHaveBeenCalledWith("expert_token", "expert-session-token");
    expect(switchTab).toHaveBeenCalledWith({ url: "/pages/workbench/index" });
  });

  it("uses the verification-code credential mode and reports disabled sessions", async () => {
    const page = createPageContext({ mobile: "13912345678", loginMode: "verificationCode", verificationCode: "123456" });
    api.login.mockRejectedValue({ statusCode: 403, code: "EXPERT_MEMBER_INACTIVE" });

    await loginPage.submit?.call(page);

    expect(api.login).toHaveBeenCalledWith({ mobile: "13912345678", verificationCode: "123456" });
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "账号已停用，请联系运营人员", icon: "none" }));
    expect(setStorageSync).not.toHaveBeenCalled();
  });
});

function createPageContext(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      mobile: "",
      password: "",
      verificationCode: "",
      loginMode: "password",
      submitting: false,
      ...overrides
    },
    setData(values: Record<string, unknown>) {
      Object.assign(this.data, values);
    }
  };
}
