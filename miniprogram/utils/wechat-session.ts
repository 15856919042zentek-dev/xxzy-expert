export interface WechatLoginResponse {
  code?: string;
}

export interface ExpertLoginResponse {
  token?: string;
}

export interface WechatSessionBootstrapOptions {
  invokeWechatLogin(options: {
    success(response: WechatLoginResponse): void;
    fail(): void;
  }): void;
  loginWithCode(code: string): Promise<ExpertLoginResponse>;
  storeToken(token: string): void;
}

export type WechatSessionBootstrapResult =
  | { status: "logged_in" }
  | { status: "unavailable" }
  | { status: "failed" };

export function bootstrapWechatSession(options: WechatSessionBootstrapOptions): Promise<WechatSessionBootstrapResult> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (result: WechatSessionBootstrapResult) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    try {
      options.invokeWechatLogin({
        success: ({ code }) => {
          if (!code) {
            settle({ status: "unavailable" });
            return;
          }

          void options
            .loginWithCode(code)
            .then((session) => {
              if (session.token) {
                options.storeToken(session.token);
              }
              settle({ status: "logged_in" });
            })
            .catch(() => settle({ status: "failed" }));
        },
        fail: () => settle({ status: "unavailable" })
      });
    } catch {
      settle({ status: "unavailable" });
    }
  });
}
