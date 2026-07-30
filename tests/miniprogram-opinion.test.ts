import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  submitOpinion: vi.fn()
}));

vi.mock("../miniprogram/services/api", () => api);

type OpinionPage = {
  data: Record<string, unknown>;
  submit?: () => Promise<void>;
};

let opinionPage: OpinionPage;
let showToast: ReturnType<typeof vi.fn>;
let navigateBack: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  (globalThis as typeof globalThis & { Page: (page: OpinionPage) => void }).Page = (page) => {
    opinionPage = page;
  };
  await import("../miniprogram/pages/cases/opinion/index");
});

beforeEach(() => {
  api.submitOpinion.mockReset();
  showToast = vi.fn();
  navigateBack = vi.fn();
  (globalThis as typeof globalThis & { wx: { showToast: typeof showToast; navigateBack: typeof navigateBack } }).wx = {
    showToast,
    navigateBack
  };
});

describe("expert opinion page", () => {
  it("reuses a stable idempotency key after a retry so a recovered request is not submitted twice", async () => {
    const page = createPageContext({ opinionSubmissionKey: "opinion-page-001" });
    api.submitOpinion.mockRejectedValueOnce(new Error("request:fail timeout")).mockResolvedValueOnce({
      status: "pending_doctor_confirm"
    });

    await opinionPage.submit?.call(page);
    await opinionPage.submit?.call(page);

    expect(api.submitOpinion).toHaveBeenNthCalledWith(
      1,
      "case-opinion-001",
      page.data.form,
      "opinion-page-001"
    );
    expect(api.submitOpinion).toHaveBeenNthCalledWith(
      2,
      "case-opinion-001",
      page.data.form,
      "opinion-page-001"
    );
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "网络连接失败，请检查网络后重试", icon: "none" }));
    expect(navigateBack).toHaveBeenCalledOnce();
  });
});

function createPageContext(overrides: Record<string, unknown> = {}) {
  const page = {
    data: {
      id: "case-opinion-001",
      form: {
        diagnosisSuggestion: "建议复查关键指标",
        examinationSuggestion: "完善检查",
        treatmentSuggestion: "结合线下评估调整治疗方案"
      },
      opinionSubmissionKey: "",
      submitting: false,
      ...overrides
    },
    setData(values: Record<string, unknown>) {
      Object.assign(this.data, values);
    }
  };

  return page;
}
