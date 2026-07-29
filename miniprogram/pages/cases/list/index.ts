import { listCases } from "../../../services/api";
import type { ConsultationCase, ConsultationStatus } from "../../../types/contracts";
import { consultationStatusText } from "../../../utils/status";

type Filter = "all" | "expert_invited" | "needs_more_info" | "pending_doctor_schedule" | "scheduled" | "pending_expert_opinion" | "pending_doctor_confirm";
type CaseListItem = ConsultationCase & { statusText: string; canContinue: boolean };

Page({
  data: {
    filters: [
      { key: "all", text: "全部" },
      { key: "expert_invited", text: "待预审" },
      { key: "needs_more_info", text: "待医生补资料" },
      { key: "pending_doctor_schedule", text: "待医生选时段" },
      { key: "scheduled", text: "已预约" },
      { key: "pending_expert_opinion", text: "待建议" },
      { key: "pending_doctor_confirm", text: "待医生确认" }
    ],
    activeFilter: "all" as Filter,
    items: [] as CaseListItem[],
    loading: true,
    error: ""
  },
  onShow() {
    void this.loadCases();
  },
  async loadCases() {
    this.setData({ loading: true });
    try {
      const filter = this.data.activeFilter === "all" ? undefined : this.data.activeFilter;
      const result = await listCases(filter);
      this.setData({
        items: result.items.map((item) => ({
          ...item,
          statusText: consultationStatusText(item.status),
          canContinue: getCaseActionUrl(item.status) !== undefined
        })),
        loading: false,
        error: ""
      });
    } catch {
      this.setData({ loading: false, error: "会诊列表加载失败，请重试" });
    }
  },
  changeFilter(event: WechatMiniprogram.BaseEvent) {
    this.setData({ activeFilter: event.currentTarget.dataset.key as Filter });
    void this.loadCases();
  },
  openCase(event: WechatMiniprogram.BaseEvent) {
    wx.navigateTo({ url: `/pages/cases/detail/index?id=${event.currentTarget.dataset.id as string}` });
  },
  openAction(event: WechatMiniprogram.BaseEvent) {
    const id = event.currentTarget.dataset.id as string;
    const status = event.currentTarget.dataset.status as ConsultationStatus;
    const url = getCaseActionUrl(status);
    if (!url) {
      return;
    }

    wx.navigateTo({ url: `${url}?id=${id}` });
  },
  retryLoad() {
    void this.loadCases();
  }
});

function getCaseActionUrl(status: ConsultationStatus) {
  if (status === "expert_invited") {
    return "/pages/cases/review/index";
  }

  if (status === "expert_accepted") {
    return "/pages/cases/appointment/index";
  }

  if (status === "scheduled" || status === "pending_expert_opinion") {
    return "/pages/cases/opinion/index";
  }

  return undefined;
}
