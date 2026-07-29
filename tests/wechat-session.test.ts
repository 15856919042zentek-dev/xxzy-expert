import { afterEach, describe, expect, it } from "vitest";
import { bootstrapWechatSession } from "../miniprogram/utils/wechat-session";

const unhandledRejections: unknown[] = [];

function recordUnhandledRejection(reason: unknown) {
  unhandledRejections.push(reason);
}

process.on("unhandledRejection", recordUnhandledRejection);

afterEach(() => {
  unhandledRejections.length = 0;
});

describe("wechat session bootstrap", () => {
  it("stores the token when WeChat login and expert login both succeed", async () => {
    const storedTokens: string[] = [];

    await expect(
      bootstrapWechatSession({
        invokeWechatLogin: ({ success }) => success({ code: "wechat-code" }),
        loginWithCode: async () => ({ token: "expert-session-token" }),
        storeToken: (token) => storedTokens.push(token)
      })
    ).resolves.toEqual({ status: "logged_in" });

    expect(storedTokens).toEqual(["expert-session-token"]);
  });

  it("settles when WeChat login is unavailable", async () => {
    await expect(
      bootstrapWechatSession({
        invokeWechatLogin: ({ fail }) => fail(),
        loginWithCode: async () => ({ token: "unused" }),
        storeToken: () => undefined
      })
    ).resolves.toEqual({ status: "unavailable" });
  });

  it("settles without an unhandled rejection when expert login times out", async () => {
    await expect(
      bootstrapWechatSession({
        invokeWechatLogin: ({ success }) => success({ code: "wechat-code" }),
        loginWithCode: async () => Promise.reject(new Error("timeout")),
        storeToken: () => undefined
      })
    ).resolves.toEqual({ status: "failed" });

    await new Promise((resolve) => setImmediate(resolve));
    expect(unhandledRejections).toEqual([]);
  });
});
