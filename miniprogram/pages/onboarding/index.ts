import { claimInvitation, getInvitation, submitExpertProfile } from "../../services/api";
import type { ExpertInvitation, ExpertProfile } from "../../types/contracts";

Page({
  data: {
    inviteCode: "QYXY-2026",
    invitation: null as ExpertInvitation | null,
    expert: null as ExpertProfile | null,
    hospital: "安徽省中医院",
    department: "内分泌科",
    title: "主任医师",
    specialties: "糖尿病, 高血压, 慢病综合管理",
    availableSlots: "周二 09:00-11:00, 周四 14:00-16:00"
  },
  onCodeInput(event: WechatMiniprogram.Input) {
    this.setData({ inviteCode: event.detail.value });
  },
  onFieldInput(event: WechatMiniprogram.Input) {
    const field = event.currentTarget.dataset.field as string;
    this.setData({ [field]: event.detail.value });
  },
  async queryInvitation() {
    const invitation = await getInvitation(this.data.inviteCode.trim());
    this.setData({ invitation });
  },
  async claim() {
    const result = await claimInvitation(this.data.inviteCode.trim());
    this.setData({ invitation: result.invitation, expert: result.expert });
    wx.showToast({ title: "已绑定邀约" });
  },
  async submitProfile() {
    const expertId = this.data.expert?.id ?? "expert-001";
    const expert = await submitExpertProfile(expertId, {
      hospital: this.data.hospital,
      department: this.data.department,
      title: this.data.title,
      specialties: splitList(this.data.specialties),
      availableSlots: splitList(this.data.availableSlots)
    });
    this.setData({ expert });
    wx.showToast({ title: "资料已提交" });
  }
});

function splitList(value: string) {
  return value
    .split(/[,，]/)
    .map((item) => item.trim())
    .filter(Boolean);
}
