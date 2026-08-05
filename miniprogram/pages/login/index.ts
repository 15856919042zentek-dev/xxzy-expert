import { login } from "../../services/api";
import { canStartAction, formatActionError } from "../../utils/action-feedback";

Page({
  data: {
    mobile: "",
    password: "",
    submitting: false
  },
  onFieldInput(event: WechatMiniprogram.Input) {
    const field = event.currentTarget.dataset.field as "mobile" | "password";
    if (["mobile", "password"].includes(field)) {
      this.setData({ [field]: event.detail.value });
    }
  },
  async submit() {
    const mobile = this.data.mobile.trim();
    const password = this.data.password;
    if (!/^1\d{10}$/.test(mobile) || !password.trim()) {
      wx.showToast({ title: "请输入手机号和登录凭证", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;
    this.setData({ submitting: true });
    try {
      const session = await login({ mobile, password });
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
