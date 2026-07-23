import { getCurrentExpert } from "../../services/api";
import type { ExpertProfile } from "../../types/contracts";
import { onboardingStatusText, serviceStatusText } from "../../utils/status";

Page({
  data: {
    expert: null as ExpertProfile | null,
    statusText: "",
    serviceText: ""
  },
  onShow() {
    void this.loadProfile();
  },
  async loadProfile() {
    const result = await getCurrentExpert();
    this.setData({
      expert: result.expert,
      statusText: onboardingStatusText(result.expert.status),
      serviceText: serviceStatusText(result.expert.serviceStatus)
    });
  },
  openOnboarding() {
    wx.navigateTo({ url: "/pages/onboarding/index" });
  },
  openEdit() {
    wx.navigateTo({ url: "/pages/profile/edit/index" });
  }
});
