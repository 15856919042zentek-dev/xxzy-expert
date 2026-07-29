import { confirmAppointment, getCase } from "../../../services/api";
import type { ConsultationCase } from "../../../types/contracts";
import { canStartAction, formatActionError } from "../../../utils/action-feedback";

Page({
  data: {
    id: "",
    caseItem: null as ConsultationCase | null,
    appointment: null as ConsultationCase["appointment"] | null,
    proposalId: "",
    scheduledAt: "",
    preparationNote: "",
    hasProposal: false,
    alreadyScheduled: false,
    loading: true,
    error: "",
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
    this.setData({ loading: true, error: "" });
    try {
      const caseItem = await getCase(id);
      const appointment = caseItem.appointment ?? null;
      const proposal = caseItem.appointmentProposal;
      const hasProposal = Boolean(proposal) && !appointment;
      this.setData({
        caseItem,
        appointment,
        proposalId: hasProposal ? proposal?.proposalId ?? "" : "",
        scheduledAt: (hasProposal ? proposal?.scheduledAt : appointment?.scheduledAt)?.trim() ?? "",
        preparationNote: hasProposal ? proposal?.preparationNote ?? "" : appointment?.preparationNote ?? "",
        hasProposal,
        alreadyScheduled: Boolean(appointment),
        error: ""
      });
    } catch {
      this.setData({ error: "病例资料加载失败，请重试" });
    } finally {
      this.setData({ loading: false });
    }
  },
  async submitAppointment() {
    if (!this.data.hasProposal || !this.data.proposalId) {
      wx.showToast({ title: "等待医生提交预约时间", icon: "none" });
      return;
    }
    const scheduledAt = this.data.scheduledAt.trim();
    if (!isIsoDateTimeWithOffset(scheduledAt)) {
      wx.showToast({ title: "预约提议时间格式无效", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      await confirmAppointment(this.data.id, scheduledAt, this.data.preparationNote, this.data.proposalId);
      wx.showToast({ title: "预约已确认" });
      wx.navigateBack();
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});

function isIsoDateTimeWithOffset(value: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value));
}
