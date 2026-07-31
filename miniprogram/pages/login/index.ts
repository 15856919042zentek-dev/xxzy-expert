import { login } from "../../services/api";
import { canStartAction, formatActionError } from "../../utils/action-feedback";

type LoginMode = "password" | "verificationCode";

Page({
  data: {
    mobile: "",
    password: "",
    verificationCode: "",
    loginMode: "password" as LoginMode,
    submitting: false
  },
  onFieldInput(event: WechatMiniprogram.Input) {
    const field = event.currentTarget.dataset.field as "mobile" | "password" | "verificationCode";
    if (["mobile", "password", "verificationCode"].includes(field)) {
      this.setData({ [field]: event.detail.value });
    }
  },
  changeMode(event: WechatMiniprogram.BaseEvent) {
    const loginMode = event.currentTarget.dataset.mode as LoginMode;
    if (loginMode === "password" || loginMode === "verificationCode") {
      this.setData({ loginMode });
    }
  },
  async submit() {
    const mobile = this.data.mobile.trim();
    const credential = this.data.loginMode === "password" ? this.data.password : this.data.verificationCode;
    if (!/^1\d{10}$/.test(mobile) || !credential.trim()) {
      wx.showToast({ title: "请输入手机号和登录凭证", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      const session = await login({
        mobile,
        ...(this.data.loginMode === "password" ? { password: credential } : { verificationCode: credential })
      });
      if (!session.token) {
        throw new Error("missing expert session token");
      }
      wx.setStorageSync("expert_token", session.token);
      wx.switchTab({ url: "/pages/workbench/index" });
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});
