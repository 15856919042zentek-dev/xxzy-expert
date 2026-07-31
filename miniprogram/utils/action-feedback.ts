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

  if (code === "EXPERT_MEMBER_INACTIVE") {
    return "账号已停用，请联系运营人员";
  }

  if (code === "EXPERT_MEMBER_ROLE_MISMATCH") {
    return "当前账号不是专家身份";
  }

  if (code === "APPOINTMENT_CANDIDATE_EXPIRED") {
    return "候选时段已过期，请刷新后重新选择";
  }

  if (code === "APPOINTMENT_CANDIDATE_UNAVAILABLE") {
    return "候选时段已不可用，请刷新后重新选择";
  }

  if (code === "APPOINTMENT_CANDIDATE_CASE_MISMATCH") {
    return "候选时段不属于当前会诊单";
  }

  if (code === "APPOINTMENT_CANDIDATE_CONFLICT") {
    return "候选时段与已有保留或已锁定时段冲突";
  }

  if (code === "APPOINTMENT_CANDIDATE_COUNT_INVALID" || code === "APPOINTMENT_CANDIDATE_TIME_INVALID") {
    return "请检查候选时段和保留截止时间";
  }

  if (statusCode === 409) {
    return "该操作已处理，请刷新后查看最新状态";
  }

  if (statusCode === 401) {
    return "登录状态已失效，请重新登录";
  }

  if (statusCode !== undefined && statusCode >= 500) {
    return "服务暂时不可用，请稍后重试";
  }

  return "网络连接失败，请检查网络后重试";
}
