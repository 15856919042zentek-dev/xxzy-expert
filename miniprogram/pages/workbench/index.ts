import { getWorkbench, wechatLogin } from "../../services/api";
import type { ConsultationCase, ExpertProfile } from "../../types/contracts";
import { consultationStatusText, serviceStatusText } from "../../utils/status";

Page({
  data: {
    expert: null as ExpertProfile | null,
    pendingInvites: [] as ConsultationCase[],
    todoCounts: {
      pendingReview: 0,
      scheduled: 0,
      pendingOpinion: 0,
      needsMoreInfo: 0
    },
    loading: true,
    error: "",
    serviceText: ""
  },
  onLoad() {
    void this.bootstrap();
  },
  onPullDownRefresh() {
    void this.loadWorkbench().finally(() => wx.stopPullDownRefresh());
  },
  async bootstrap() {
    try {
      await new Promise<void>((resolve) => {
        wx.login({
          success: async ({ code }) => {
            if (code) {
              const session = await wechatLogin(code);
              if (session.token) {
                wx.setStorageSync("expert_token", session.token);
              }
            }
            resolve();
          },
          fail: () => resolve()
        });
      });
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
        todoCounts: result.todoCounts,
        serviceText: serviceStatusText(result.expert.serviceStatus),
        error: ""
      });
    } catch {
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
    void this.loadWorkbench();
  }
});
