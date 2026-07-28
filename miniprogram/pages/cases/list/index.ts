import { listCases } from "../../../services/api";
import type { ConsultationCase, ConsultationStatus } from "../../../types/contracts";
import { consultationStatusText } from "../../../utils/status";

type Filter = "all" | "expert_invited" | "scheduled" | "pending_expert_opinion" | "pending_doctor_confirm";

Page({
  data: {
    filters: [
      { key: "all", text: "全部" },
      { key: "expert_invited", text: "待预审" },
      { key: "scheduled", text: "已预约" },
      { key: "pending_expert_opinion", text: "待建议" },
      { key: "pending_doctor_confirm", text: "待医生确认" }
    ],
    activeFilter: "all" as Filter,
    items: [] as Array<ConsultationCase & { statusText: string }>,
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
          statusText: consultationStatusText(item.status)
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
    const url =
      status === "expert_invited"
        ? `/pages/cases/review/index?id=${id}`
        : status === "expert_accepted"
          ? `/pages/cases/appointment/index?id=${id}`
          : `/pages/cases/opinion/index?id=${id}`;

    wx.navigateTo({ url });
  },
  retryLoad() {
    void this.loadCases();
  }
});
