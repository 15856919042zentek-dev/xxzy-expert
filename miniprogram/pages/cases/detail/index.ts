import { getCase } from "../../../services/api";
import type { ConsultationCase } from "../../../types/contracts";
import { consultationStatusText } from "../../../utils/status";

Page({
  data: {
    id: "",
    caseItem: null as (ConsultationCase & { statusText: string }) | null,
    loading: true,
    error: ""
  },
  onLoad(options) {
    const id = options["id"];
    if (typeof id === "string") {
      this.setData({ id });
    }
  },
  onShow() {
    if (this.data.id) {
      void this.loadCase(this.data.id);
    }
  },
  async loadCase(id: string) {
    this.setData({ loading: true });
    try {
      const item = await getCase(id);
      this.setData({
        caseItem: {
          ...item,
          statusText: consultationStatusText(item.status)
        },
        error: ""
      });
    } catch {
      this.setData({ error: "病例资料加载失败，请重试" });
    } finally {
      this.setData({ loading: false });
    }
  },
  openReview() {
    wx.navigateTo({ url: `/pages/cases/review/index?id=${this.data.id}` });
  },
  openAppointment() {
    wx.navigateTo({ url: `/pages/cases/appointment/index?id=${this.data.id}` });
  },
  openOpinion() {
    wx.navigateTo({ url: `/pages/cases/opinion/index?id=${this.data.id}` });
  },
  previewAttachment(event: WechatMiniprogram.BaseEvent) {
    const url = event.currentTarget.dataset.url as string | undefined;
    const name = event.currentTarget.dataset.name as string | undefined;
    if (!url) {
      wx.showToast({ title: "暂无附件地址", icon: "none" });
      return;
    }

    if (isPdfAttachment(url, name)) {
      previewPdfAttachment(url);
      return;
    }

    if (isImageAttachment(url, name)) {
      previewImageAttachment(url);
      return;
    }

    wx.showToast({ title: "暂不支持预览此附件", icon: "none" });
  },
  retryLoad() {
    if (this.data.id) {
      void this.loadCase(this.data.id);
    }
  }
});

function previewImageAttachment(url: string) {
  const finish = showAttachmentLoading();
  try {
    wx.previewImage({
      urls: [url],
      current: url,
      fail: () => {
        showAttachmentToast("图片预览失败，请稍后重试");
        finish();
      },
      complete: finish
    });
  } catch {
    showAttachmentToast("图片预览失败，请稍后重试");
    finish();
  }
}

function previewPdfAttachment(url: string) {
  const finish = showAttachmentLoading();
  try {
    wx.downloadFile({
      url,
      success: (result) => {
        if (result.statusCode < 200 || result.statusCode >= 300 || !result.tempFilePath) {
          showAttachmentToast("附件下载失败，请稍后重试");
          finish();
          return;
        }

        try {
          wx.openDocument({
            filePath: result.tempFilePath,
            fileType: "pdf",
            showMenu: true,
            fail: () => {
              showAttachmentToast("PDF 预览失败，请稍后重试");
              finish();
            },
            complete: finish
          });
        } catch {
          showAttachmentToast("PDF 预览失败，请稍后重试");
          finish();
        }
      },
      fail: () => {
        showAttachmentToast("附件下载失败，请稍后重试");
        finish();
      }
    });
  } catch {
    showAttachmentToast("附件下载失败，请稍后重试");
    finish();
  }
}

function showAttachmentLoading() {
  let completed = false;
  wx.showLoading({ title: "正在打开附件", mask: true });

  return () => {
    if (completed) {
      return;
    }
    completed = true;
    wx.hideLoading();
  };
}

function showAttachmentToast(title: string) {
  wx.showToast({ title, icon: "none" });
}

function isPdfAttachment(url: string, name?: string) {
  return hasExtension(name, /\.pdf$/i) || hasExtension(url, /\.pdf(?:[?#]|$)/i);
}

function isImageAttachment(url: string, name?: string) {
  return (
    hasExtension(name, /\.(?:png|jpe?g|gif|webp|bmp|heic)$/i) ||
    hasExtension(url, /\.(?:png|jpe?g|gif|webp|bmp|heic)(?:[?#]|$)/i)
  );
}

function hasExtension(value: string | undefined, pattern: RegExp) {
  return typeof value === "string" && pattern.test(value);
}
