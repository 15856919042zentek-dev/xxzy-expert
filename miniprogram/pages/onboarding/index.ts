import { claimInvitation, getInvitation, submitExpertProfile } from "../../services/api";
import type { ExpertInvitation, ExpertProfile } from "../../types/contracts";
import { canStartAction, formatActionError } from "../../utils/action-feedback";

Page({
  data: {
    inviteCode: "QYXY-2026",
    invitation: null as ExpertInvitation | null,
    expert: null as ExpertProfile | null,
    hospital: "安徽省中医院",
    department: "内分泌科",
    title: "主任医师",
    specialties: "糖尿病, 高血压, 慢病综合管理",
    availableSlots: "周二 09:00-11:00, 周四 14:00-16:00",
    submitting: false
  },
  onCodeInput(event: WechatMiniprogram.Input) {
    this.setData({ inviteCode: event.detail.value });
  },
  onFieldInput(event: WechatMiniprogram.Input) {
    const field = event.currentTarget.dataset.field as string;
    this.setData({ [field]: event.detail.value });
  },
  async queryInvitation() {
    if (!this.data.inviteCode.trim()) {
      wx.showToast({ title: "请输入邀请码", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      const invitation = await getInvitation(this.data.inviteCode.trim());
      this.setData({ invitation });
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  },
  async claim() {
    if (!this.data.inviteCode.trim()) {
      wx.showToast({ title: "请输入邀请码", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      const result = await claimInvitation(this.data.inviteCode.trim());
      this.setData({ invitation: result.invitation, expert: result.expert });
      wx.showToast({ title: "已绑定邀约" });
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  },
  async submitProfile() {
    const expertId = this.data.expert?.id ?? "expert-001";
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      const expert = await submitExpertProfile(expertId, {
        hospital: this.data.hospital,
        department: this.data.department,
        title: this.data.title,
        specialties: splitList(this.data.specialties),
        availableSlots: splitList(this.data.availableSlots)
      });
      this.setData({ expert });
      wx.showToast({ title: "资料已提交" });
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
