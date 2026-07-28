export interface RequestFailure {
  statusCode?: number;
}

export function canStartAction(submitting: boolean) {
  return !submitting;
}

export function formatActionError(error: unknown) {
  const statusCode = typeof error === "object" && error !== null ? (error as RequestFailure).statusCode : undefined;

  if (statusCode === 409) {
    return "该操作已处理，请刷新后查看最新状态";
  }

  if (statusCode === 401) {
    return "登录状态已失效，请返回工作台重新登录";
  }

  if (statusCode !== undefined && statusCode >= 500) {
    return "服务暂时不可用，请稍后重试";
  }

  return "网络连接失败，请检查网络后重试";
}
