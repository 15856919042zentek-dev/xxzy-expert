import type { ConsultationStatus, ExpertOnboardingStatus } from "../types/contracts";

export function consultationStatusText(status: ConsultationStatus): string {
  const map: Record<ConsultationStatus, string> = {
    draft: "草稿",
    submitted: "已提交",
    expert_invited: "待预审",
    needs_more_info: "待补资料",
    expert_accepted: "已接受",
    pending_doctor_schedule: "待医生选时段",
    scheduled: "已预约",
    pending_expert_opinion: "待建议",
    pending_doctor_confirm: "待医生确认",
    completed: "待质控",
    archived: "已归档",
    expert_declined: "已婉拒",
    cancelled: "已取消",
    closed_incomplete: "已关闭"
  };

  return map[status];
}

export function onboardingStatusText(status: ExpertOnboardingStatus): string {
  const map: Record<ExpertOnboardingStatus, string> = {
    invited: "待完善资料",
    profile_submitted: "待完善资料",
    under_review: "待完善资料",
    active: "可接诊",
    paused: "暂停接诊",
    rejected: "审核未通过"
  };

  return map[status];
}

export function serviceStatusText(status: "available" | "busy" | "offline" | "paused"): string {
  const map = {
    available: "可接诊",
    busy: "忙碌",
    offline: "离线",
    paused: "暂停接诊"
  };

  return map[status];
}
