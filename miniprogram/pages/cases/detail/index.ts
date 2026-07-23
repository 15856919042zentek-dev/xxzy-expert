import { getCase } from "../../../services/api";
import type { ConsultationCase } from "../../../types/contracts";
import { consultationStatusText } from "../../../utils/status";

Page({
  data: {
    id: "",
    caseItem: null as (ConsultationCase & { statusText: string }) | null
  },
  onLoad(options) {
    const id = options["id"];
    if (typeof id === "string") {
      this.setData({ id });
      void this.loadCase(id);
    }
  },
  async loadCase(id: string) {
    const item = await getCase(id);
    this.setData({
      caseItem: {
        ...item,
        statusText: consultationStatusText(item.status)
      }
    });
  },
  openReview() {
    wx.navigateTo({ url: `/pages/cases/review/index?id=${this.data.id}` });
  },
  openAppointment() {
    wx.navigateTo({ url: `/pages/cases/appointment/index?id=${this.data.id}` });
  },
  openOpinion() {
    wx.navigateTo({ url: `/pages/cases/opinion/index?id=${this.data.id}` });
  },
  previewAttachment(event: WechatMiniprogram.BaseEvent) {
    const url = event.currentTarget.dataset.url as string | undefined;
    if (!url) {
      wx.showToast({ title: "暂无附件地址", icon: "none" });
      return;
    }
    wx.showToast({ title: "附件预览待接入受控 URL", icon: "none" });
  }
});
