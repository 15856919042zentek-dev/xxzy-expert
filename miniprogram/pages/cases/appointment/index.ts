import { confirmAppointment, getCase } from "../../../services/api";
import type { ConsultationCase } from "../../../types/contracts";
import { canStartAction, formatActionError } from "../../../utils/action-feedback";

Page({
  data: {
    id: "",
    caseItem: null as ConsultationCase | null,
    scheduledAt: "2026-07-24T09:30:00+08:00",
    preparationNote: "",
    submitting: false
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
  onScheduledInput(event: WechatMiniprogram.Input) {
    this.setData({ scheduledAt: event.detail.value });
  },
  onNoteInput(event: WechatMiniprogram.Input) {
    this.setData({ preparationNote: event.detail.value });
  },
  async submitAppointment() {
    if (!this.data.scheduledAt.trim()) {
      wx.showToast({ title: "请填写预约时间", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      await confirmAppointment(this.data.id, this.data.scheduledAt, this.data.preparationNote);
      wx.showToast({ title: "预约已确认" });
      wx.navigateBack();
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
