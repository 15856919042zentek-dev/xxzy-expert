import { acceptCase, declineCase, getCase, requestMoreInfo } from "../../../services/api";
import type { ConsultationCase } from "../../../types/contracts";

Page({
  data: {
    id: "",
    caseItem: null as ConsultationCase | null,
    note: "",
    reason: ""
  },
  onLoad(options) {
    const id = options["id"];
    if (typeof id === "string") {
      this.setData({ id });
      void this.loadCase(id);
    }
  },
  async loadCase(id: string) {
    this.setData({ caseItem: await getCase(id) });
  },
  onNoteInput(event: WechatMiniprogram.Input) {
    this.setData({ note: event.detail.value });
  },
  onReasonInput(event: WechatMiniprogram.Input) {
    this.setData({ reason: event.detail.value });
  },
  async handleMoreInfo() {
    if (!this.data.note.trim()) {
      wx.showToast({ title: "请填写补充资料要求", icon: "none" });
      return;
    }
    await requestMoreInfo(this.data.id, this.data.note);
    wx.showToast({ title: "已要求补充资料" });
    wx.navigateBack();
  },
  async handleAccept() {
    await acceptCase(this.data.id);
    wx.showToast({ title: "已接受邀约" });
    wx.navigateTo({ url: `/pages/cases/appointment/index?id=${this.data.id}` });
  },
  async handleDecline() {
    if (!this.data.reason.trim()) {
      wx.showToast({ title: "请填写婉拒原因", icon: "none" });
      return;
    }
    await declineCase(this.data.id, this.data.reason);
    wx.showToast({ title: "已婉拒邀约" });
    wx.navigateBack();
  }
});
