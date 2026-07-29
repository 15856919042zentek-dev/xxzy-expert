import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getCase: vi.fn(),
  confirmAppointment: vi.fn()
}));

vi.mock("../miniprogram/services/api", () => api);

type AppointmentPage = {
  data: Record<string, unknown>;
  loadCase?: (id: string) => Promise<void>;
  submitAppointment?: () => Promise<void>;
};

let appointmentPage: AppointmentPage;
let showToast: ReturnType<typeof vi.fn>;
let navigateBack: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  (globalThis as typeof globalThis & { Page: (page: AppointmentPage) => void }).Page = (page) => {
    appointmentPage = page;
  };
  await import("../miniprogram/pages/cases/appointment/index");
});

beforeEach(() => {
  api.getCase.mockReset();
  api.confirmAppointment.mockReset();
  showToast = vi.fn();
  navigateBack = vi.fn();
  (globalThis as typeof globalThis & { wx: { showToast: typeof showToast; navigateBack: typeof navigateBack } }).wx = {
    showToast,
    navigateBack
  };
});

describe("appointment proposal page", () => {
  it("loads the doctor proposal without a fixed sample time", async () => {
    const proposal = {
      proposalId: "proposal-page-001",
      scheduledAt: "2026-07-29T18:00:00.000+08:00",
      preparationNote: "请准备近期检查结果"
    };
    api.getCase.mockResolvedValue({ id: "case-page-001", status: "expert_accepted", appointmentProposal: proposal });
    const page = createPageContext();

    await appointmentPage.loadCase?.call(page, "case-page-001");

    expect(page.data).toMatchObject({
      proposalId: proposal.proposalId,
      scheduledAt: proposal.scheduledAt,
      preparationNote: proposal.preparationNote,
      hasProposal: true
    });
  });

  it("does not submit an appointment before the doctor creates a proposal", async () => {
    const page = createPageContext({ scheduledAt: "", proposalId: "", hasProposal: false });

    await appointmentPage.submitAppointment?.call(page);

    expect(api.confirmAppointment).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "等待医生提交预约时间", icon: "none" }));
  });

  for (const scheduledAt of ["2026-07-29T10:00:00.000Z", "2026-07-29T18:00:00.000+08:00"]) {
    it(`confirms the untouched doctor proposal with ${scheduledAt}`, async () => {
      const page = createPageContext({
        proposalId: "proposal-page-confirm",
        scheduledAt,
        preparationNote: "请准备近期检查结果",
        hasProposal: true
      });
      api.confirmAppointment.mockResolvedValue({ status: "scheduled" });

      await appointmentPage.submitAppointment?.call(page);

      expect(api.confirmAppointment).toHaveBeenCalledWith(
        "case-page-001",
        scheduledAt,
        "请准备近期检查结果",
        "proposal-page-confirm"
      );
      expect(navigateBack).toHaveBeenCalledOnce();
    });
  }

  it("rejects an invalid proposal time before calling the expert API", async () => {
    const page = createPageContext({
      proposalId: "proposal-invalid-time",
      scheduledAt: "2026-07-29 18:00",
      hasProposal: true
    });

    await appointmentPage.submitAppointment?.call(page);

    expect(api.confirmAppointment).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "预约提议时间格式无效", icon: "none" }));
  });
});

function createPageContext(overrides: Record<string, unknown> = {}) {
  const page = {
    data: {
      id: "case-page-001",
      caseItem: null,
      appointment: null,
      proposalId: "",
      scheduledAt: "",
      preparationNote: "",
      hasProposal: false,
      submitting: false,
      ...overrides
    },
    setData(values: Record<string, unknown>) {
      Object.assign(this.data, values);
    }
  };

  return page;
}
