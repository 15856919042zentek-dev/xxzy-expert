import type { ExpertMiniProgramApp } from "./types/app";

App<ExpertMiniProgramApp>({
  globalData: {
    appName: "乡贤助医专家端",
    apiBaseUrl: "http://127.0.0.1:4102"
  },
  onLaunch() {
    wx.setNavigationBarColor({
      frontColor: "#ffffff",
      backgroundColor: "#1665d8"
    });
  }
});
