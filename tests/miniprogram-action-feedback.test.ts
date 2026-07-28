import { describe, expect, it } from "vitest";
import { canStartAction, formatActionError } from "../miniprogram/utils/action-feedback";

describe("expert mini-program action feedback", () => {
  it("prevents a second action while the first request is pending", () => {
    expect(canStartAction(false)).toBe(true);
    expect(canStartAction(true)).toBe(false);
  });

  it("explains that a duplicate action has already been handled", () => {
    expect(formatActionError({ statusCode: 409 })).toBe("该操作已处理，请刷新后查看最新状态");
  });

  it("offers a retry path when the expert API is temporarily unavailable", () => {
    expect(formatActionError({ statusCode: 503 })).toBe("服务暂时不可用，请稍后重试");
  });

  it("tells the expert when the local session is no longer valid", () => {
    expect(formatActionError({ statusCode: 401 })).toBe("登录状态已失效，请返回工作台重新登录");
  });

  it("gives a clear fallback for network errors", () => {
    expect(formatActionError(new Error("request:fail timeout"))).toBe("网络连接失败，请检查网络后重试");
  });
});
