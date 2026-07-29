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

  it("explains when an appointment candidate has already been selected", () => {
    expect(formatActionError({ statusCode: 409, code: "APPOINTMENT_CANDIDATE_UNAVAILABLE" })).toBe(
      "候选时段已不可用，请刷新后重新选择"
    );
  });

  it("explains when an appointment candidate has expired", () => {
    expect(formatActionError({ statusCode: 409, code: "APPOINTMENT_CANDIDATE_EXPIRED" })).toBe(
      "候选时段已过期，请刷新后重新选择"
    );
  });

  it("explains when an appointment candidate belongs to another case", () => {
    expect(formatActionError({ statusCode: 409, code: "APPOINTMENT_CANDIDATE_CASE_MISMATCH" })).toBe(
      "候选时段不属于当前会诊单"
    );
  });

  it("explains when a proposed candidate conflicts with the expert schedule", () => {
    expect(formatActionError({ statusCode: 409, code: "APPOINTMENT_CANDIDATE_CONFLICT" })).toBe(
      "候选时段与已有保留或已锁定时段冲突"
    );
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
