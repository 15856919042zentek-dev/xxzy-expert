import { getWorkbench } from "../../services/api";
import type { ConsultationCase, ExpertProfile } from "../../types/contracts";
import { consultationStatusText, serviceStatusText } from "../../utils/status";

Page({
  data: {
    expert: null as ExpertProfile | null,
    pendingInvites: [] as ConsultationCase[],
    scheduledAppointments: [] as ConsultationCase[],
    todoCounts: {
      pendingReview: 0,
      scheduled: 0,
      pendingOpinion: 0,
      needsMoreInfo: 0
    },
    loading: true,
    error: "",
    serviceText: "",
    onboardingRequired: false
  },
  onLoad() {
    void this.bootstrap();
  },
  onShow() {
    if (!this.data.loading) {
      void this.loadWorkbench();
    }
  },
  onPullDownRefresh() {
    void this.bootstrap().finally(() => wx.stopPullDownRefresh());
  },
  async bootstrap() {
    this.setData({ loading: true, error: "" });
    if (!wx.getStorageSync("expert_token")) {
      wx.reLaunch({ url: "/pages/login/index" });
      this.setData({ loading: false });
      return;
    }
    try {
      await this.loadWorkbench();
    } catch {
      this.setData({ error: "工作台加载失败，请检查网络后重试" });
    } finally {
      this.setData({ loading: false });
    }
  },
  async loadWorkbench() {
    try {
      const result = await getWorkbench();
      this.setData({
        expert: result.expert,
        pendingInvites: result.pendingInvites,
        scheduledAppointments: result.scheduledAppointments,
        todoCounts: result.todoCounts,
        serviceText: serviceStatusText(result.expert.serviceStatus),
        onboardingRequired: result.onboardingRequired ?? false,
        error: ""
      });
      if (result.onboardingRequired) {
        wx.navigateTo({ url: "/pages/onboarding/index" });
      }
    } catch (error) {
      if (isSessionError(error)) {
        wx.removeStorageSync("expert_token");
        wx.reLaunch({ url: "/pages/login/index" });
        return;
      }
      this.setData({ error: "工作台加载失败，请检查网络后重试" });
    }
  },
  statusText(event: WechatMiniprogram.BaseEvent) {
    const status = event.currentTarget.dataset.status as ConsultationCase["status"];
    return consultationStatusText(status);
  },
  openCase(event: WechatMiniprogram.BaseEvent) {
    const id = event.currentTarget.dataset.id as string;
    wx.navigateTo({ url: `/pages/cases/detail/index?id=${id}` });
  },
  openReview(event: WechatMiniprogram.BaseEvent) {
    const id = event.currentTarget.dataset.id as string;
    wx.navigateTo({ url: `/pages/cases/review/index?id=${id}` });
  },
  openPendingOpinion() {
    wx.switchTab({ url: "/pages/cases/list/index" });
  },
  openOnboarding() {
    wx.navigateTo({ url: "/pages/onboarding/index" });
  },
  retryLoad() {
    void this.bootstrap();
  }
});

function isSessionError(error: unknown) {
  return typeof error === "object" && error !== null && (error as { statusCode?: unknown }).statusCode === 401;
}
