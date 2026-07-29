import type { ExpertMiniProgramApp } from "../types/app";

type RequestPayload = string | WechatMiniprogram.IAnyObject | ArrayBuffer;

interface RequestOptions<TBody extends RequestPayload> {
  method?: "GET" | "POST";
  data?: TBody;
  header?: Record<string, string>;
}

export class ExpertApiRequestError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string | undefined
  ) {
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
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.header ?? {})
      },
      success(response) {
        if (response.statusCode >= 200 && response.statusCode < 300) {
          resolve(response.data as TResponse);
          return;
        }

        const error = parseResponseError(response.data);
        reject(new ExpertApiRequestError(response.statusCode, error.message ?? `请求失败：${response.statusCode}`, error.code));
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

function parseResponseError(data: unknown): { code?: string; message?: string } {
  if (typeof data !== "object" || data === null) {
    return {};
  }

  const value = data as Record<string, unknown>;
  return {
    ...(typeof value.code === "string" ? { code: value.code } : {}),
    ...(typeof value.message === "string" ? { message: value.message } : {})
  };
}
