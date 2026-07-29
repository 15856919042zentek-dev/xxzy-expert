import { beforeAll, describe, expect, it, vi } from "vitest";

type PreviewImageOptions = {
  urls: string[];
  current: string;
  fail?: () => void;
  complete?: () => void;
};

type DownloadFileOptions = {
  url: string;
  success?: (result: { statusCode: number; tempFilePath?: string }) => void;
  fail?: () => void;
};

type OpenDocumentOptions = {
  filePath: string;
  fileType: string;
  complete?: () => void;
  fail?: () => void;
};

type DetailPage = {
  previewAttachment(event: WechatMiniprogram.BaseEvent): void;
};

type MiniProgramApi = {
  showLoading: ReturnType<typeof vi.fn>;
  hideLoading: ReturnType<typeof vi.fn>;
  showToast: ReturnType<typeof vi.fn>;
  previewImage: ReturnType<typeof vi.fn>;
  downloadFile: ReturnType<typeof vi.fn>;
  openDocument: ReturnType<typeof vi.fn>;
};

let detailPage: DetailPage;

beforeAll(async () => {
  (globalThis as typeof globalThis & { Page: (page: DetailPage) => void }).Page = (page) => {
    detailPage = page;
  };

  await import("../miniprogram/pages/cases/detail/index");
});

describe("case attachment preview", () => {
  it("routes an image attachment to wx.previewImage and settles loading", () => {
    const wx = installWx({
      previewImage: vi.fn((options: PreviewImageOptions) => options.complete?.())
    });

    detailPage.previewAttachment(attachmentEvent("https://files.example.test/report.png", "report.png"));

    expect(wx.showLoading).toHaveBeenCalledOnce();
    expect(wx.previewImage).toHaveBeenCalledWith(
      expect.objectContaining({
        current: "https://files.example.test/report.png",
        urls: ["https://files.example.test/report.png"]
      })
    );
    expect(wx.downloadFile).not.toHaveBeenCalled();
    expect(wx.hideLoading).toHaveBeenCalledOnce();
  });

  it("downloads a PDF before opening it as a PDF document", () => {
    const wx = installWx({
      downloadFile: vi.fn((options: DownloadFileOptions) => {
        options.success?.({ statusCode: 200, tempFilePath: "/tmp/consultation.pdf" });
      }),
      openDocument: vi.fn((options: OpenDocumentOptions) => options.complete?.())
    });

    detailPage.previewAttachment(attachmentEvent("https://files.example.test/consultation?signature=masked", "consultation.pdf"));

    expect(wx.previewImage).not.toHaveBeenCalled();
    expect(wx.downloadFile).toHaveBeenCalledWith(expect.objectContaining({ url: "https://files.example.test/consultation?signature=masked" }));
    expect(wx.openDocument).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: "/tmp/consultation.pdf", fileType: "pdf" })
    );
    expect(wx.hideLoading).toHaveBeenCalledOnce();
  });

  it("explains an image preview failure and closes loading", () => {
    const wx = installWx({
      previewImage: vi.fn((options: PreviewImageOptions) => options.fail?.())
    });

    detailPage.previewAttachment(attachmentEvent("https://files.example.test/report.jpg", "report.jpg"));

    expect(wx.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "图片预览失败，请稍后重试", icon: "none" }));
    expect(wx.hideLoading).toHaveBeenCalledOnce();
  });

  it("explains a PDF download failure and closes loading", () => {
    const wx = installWx({
      downloadFile: vi.fn((options: DownloadFileOptions) => options.fail?.())
    });

    detailPage.previewAttachment(attachmentEvent("https://files.example.test/consultation.pdf", "consultation.pdf"));

    expect(wx.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "附件下载失败，请稍后重试", icon: "none" }));
    expect(wx.hideLoading).toHaveBeenCalledOnce();
  });

  it("explains a PDF open failure and closes loading", () => {
    const wx = installWx({
      downloadFile: vi.fn((options: DownloadFileOptions) => {
        options.success?.({ statusCode: 200, tempFilePath: "/tmp/consultation.pdf" });
      }),
      openDocument: vi.fn((options: OpenDocumentOptions) => options.fail?.())
    });

    detailPage.previewAttachment(attachmentEvent("https://files.example.test/consultation.pdf", "consultation.pdf"));

    expect(wx.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "PDF 预览失败，请稍后重试", icon: "none" }));
    expect(wx.hideLoading).toHaveBeenCalledOnce();
  });

  it("gives clear feedback without starting loading when an attachment URL is missing", () => {
    const wx = installWx();

    detailPage.previewAttachment(attachmentEvent(undefined, "consultation.pdf"));

    expect(wx.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "暂无附件地址", icon: "none" }));
    expect(wx.showLoading).not.toHaveBeenCalled();
    expect(wx.hideLoading).not.toHaveBeenCalled();
  });

  it("rejects unsupported attachment types without opening a preview", () => {
    const wx = installWx();

    detailPage.previewAttachment(attachmentEvent("https://files.example.test/archive.zip", "archive.zip"));

    expect(wx.previewImage).not.toHaveBeenCalled();
    expect(wx.downloadFile).not.toHaveBeenCalled();
    expect(wx.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "暂不支持预览此附件", icon: "none" }));
    expect(wx.showLoading).not.toHaveBeenCalled();
  });
});

function attachmentEvent(url: string | undefined, name: string): WechatMiniprogram.BaseEvent {
  return {
    currentTarget: {
      dataset: { url, name }
    }
  } as unknown as WechatMiniprogram.BaseEvent;
}

function installWx(overrides: Partial<MiniProgramApi> = {}): MiniProgramApi {
  const api: MiniProgramApi = {
    showLoading: vi.fn(),
    hideLoading: vi.fn(),
    showToast: vi.fn(),
    previewImage: vi.fn(),
    downloadFile: vi.fn(),
    openDocument: vi.fn(),
    ...overrides
  };

  (globalThis as typeof globalThis & { wx: MiniProgramApi }).wx = api;
  return api;
}
