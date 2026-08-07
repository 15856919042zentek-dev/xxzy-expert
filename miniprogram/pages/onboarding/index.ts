import { getCurrentExpert, submitExpertProfile } from "../../services/api";
import type { ExpertInvitation, ExpertProfile } from "../../types/contracts";
import { canStartAction, formatActionError } from "../../utils/action-feedback";

Page({
  data: {
    invitation: null as ExpertInvitation | null,
    expert: null as ExpertProfile | null,
    hospital: "安徽省中医院",
    department: "内分泌科",
    title: "主任医师",
    specialties: "糖尿病, 高血压, 慢病综合管理",
    availableSlots: "周二 09:00-11:00, 周四 14:00-16:00",
    submitting: false,
    availabilityConsent: false
  },
  onLoad() {
    void this.loadExpert();
  },
  async loadExpert() {
    try {
      const result = await getCurrentExpert();
      this.setData({ expert: result.expert, hospital: result.expert.hospital, department: result.expert.department, title: result.expert.title });
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    }
  },
  onFieldInput(event: WechatMiniprogram.Input) {
    const field = event.currentTarget.dataset.field as string;
    this.setData({ [field]: event.detail.value });
  },
  onConsentChange(event: WechatMiniprogram.BaseEvent & { detail: { value: string[] } }) {
    this.setData({ availabilityConsent: event.detail.value.includes("consent") });
  },
  async submitProfile() {
    const expertId = this.data.expert?.id;
    if (!expertId) {
      wx.showToast({ title: "请先登录后再补充资料", icon: "none" });
      return;
    }
    if (!this.data.availabilityConsent) {
      wx.showToast({ title: "请先同意参与会诊并允许接诊", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      const expert = await submitExpertProfile(expertId, {
        hospital: this.data.hospital,
        department: this.data.department,
        title: this.data.title,
        specialties: splitList(this.data.specialties),
        availableSlots: splitList(this.data.availableSlots),
        availabilityConsent: true
      });
      this.setData({ expert });
      wx.showToast({ title: "已完成资料补充，可接诊" });
      wx.switchTab({ url: "/pages/workbench/index" });
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});

function splitList(value: string) {
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
