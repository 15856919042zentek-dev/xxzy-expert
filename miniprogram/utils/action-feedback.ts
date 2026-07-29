export interface RequestFailure {
  statusCode?: number;
  code?: string;
}

export function canStartAction(submitting: boolean) {
  return !submitting;
}

export function formatActionError(error: unknown) {
  const failure = typeof error === "object" && error !== null ? (error as RequestFailure) : undefined;
  const statusCode = failure?.statusCode;
  const code = failure?.code;

  if (code === "APPOINTMENT_PROPOSAL_REQUIRED") {
    return "等待医生提交预约时间";
  }

  if (code === "APPOINTMENT_PROPOSAL_CONFLICT" || code === "APPOINTMENT_PROPOSAL_MISMATCH") {
    return "预约提议已变更或失效，请刷新后重新确认";
  }

  if (code === "APPOINTMENT_TIME_INVALID") {
    return "预约提议时间格式无效，请刷新后重新确认";
  }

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
