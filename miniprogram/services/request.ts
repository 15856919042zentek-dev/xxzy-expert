import type { ExpertMiniProgramApp } from "../types/app";

type RequestPayload = string | WechatMiniprogram.IAnyObject | ArrayBuffer;

interface RequestOptions<TBody extends RequestPayload> {
  method?: "GET" | "POST";
  data?: TBody;
}

export class ExpertApiRequestError extends Error {
  constructor(public readonly statusCode: number, message: string) {
    super(message);
  }
}

export function request<TResponse, TBody = unknown>(
  path: string,
  options: RequestOptions<TBody & RequestPayload> = {}
): Promise<TResponse> {
  const app = getApp<ExpertMiniProgramApp>();
  const token = wx.getStorageSync("expert_token") as string | undefined;

  return new Promise((resolve, reject) => {
    const method = options.method ?? "GET";
    const requestOptions: WechatMiniprogram.RequestOption = {
      url: `${app.globalData.apiBaseUrl}${path}`,
      method,
      timeout: 10000,
      header: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response.data as TResponse);
          return;
        }

        reject(new ExpertApiRequestError(response.statusCode, `请求失败：${response.statusCode}`));
      },
      fail(error) {
        reject(new ExpertApiRequestError(0, error.errMsg));
      }
    };

    if (options.data !== undefined) {
      requestOptions.data = options.data;
    } else if (method === "POST") {
      requestOptions.data = {};
    }

    wx.request(requestOptions);
  });
}
