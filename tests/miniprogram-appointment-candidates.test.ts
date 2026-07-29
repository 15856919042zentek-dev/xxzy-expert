import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getCase: vi.fn(),
  submitAppointmentCandidates: vi.fn()
}));

vi.mock("../miniprogram/services/api", () => api);

type AppointmentPage = {
  data: Record<string, unknown>;
  loadCase?: (id: string) => Promise<void>;
  addSlot?: () => void;
  removeSlot?: (event: WechatMiniprogram.BaseEvent) => void;
  submitCandidates?: () => Promise<void>;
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
  api.submitAppointmentCandidates.mockReset();
  showToast = vi.fn();
  navigateBack = vi.fn();
  (globalThis as typeof globalThis & { wx: { showToast: typeof showToast; navigateBack: typeof navigateBack } }).wx = {
    showToast,
    navigateBack
  };
});

describe("appointment candidate page", () => {
  it("starts an accepted case with three picker-based candidate slots", async () => {
    api.getCase.mockResolvedValue({ id: "case-slot-001", status: "expert_accepted" });
    const page = createPageContext();

    await appointmentPage.loadCase?.call(page, "case-slot-001");

    expect(page.data).toMatchObject({ canOfferCandidates: true, alreadyScheduled: false });
    expect(page.data.slots).toHaveLength(3);
    expect(page.data).not.toHaveProperty("proposalId");
  });

  it("allows one to five slots and prevents removing the final slot", () => {
    const page = createPageContext({ slots: [slot()] });

    appointmentPage.removeSlot?.call(page, { currentTarget: { dataset: { index: 0 } } } as WechatMiniprogram.BaseEvent);
    expect(page.data.slots).toHaveLength(1);

    for (let index = 0; index < 5; index += 1) appointmentPage.addSlot?.call(page);
    expect(page.data.slots).toHaveLength(5);
  });

  it("submits the selected candidates once with a stable idempotency key", async () => {
    const page = createPageContext({ canOfferCandidates: true, slots: [slot()], submissionKey: "offer-page-001" });
    api.submitAppointmentCandidates.mockResolvedValue({ status: "pending_doctor_schedule" });

    await appointmentPage.submitCandidates?.call(page);

    expect(api.submitAppointmentCandidates).toHaveBeenCalledWith(
      "case-slot-001",
      [
        {
          startsAt: "2030-08-10T09:00:00+08:00",
          endsAt: "2030-08-10T10:00:00+08:00",
          holdExpiresAt: "2030-08-10T08:30:00+08:00"
        }
      ],
      "offer-page-001"
    );
    expect(navigateBack).toHaveBeenCalledOnce();
  });

  it("keeps a doctor-locked appointment read-only and does not submit candidates", async () => {
    api.getCase.mockResolvedValue({
      id: "case-slot-001",
      status: "scheduled",
      appointment: {
        id: "appointment-001",
        candidateId: "candidate-001",
        scheduledAt: "2030-08-10T09:00:00.000Z",
        endsAt: "2030-08-10T10:00:00.000Z",
        confirmedByDoctorId: "doctor-001"
      }
    });
    const page = createPageContext();

    await appointmentPage.loadCase?.call(page, "case-slot-001");
    await appointmentPage.submitCandidates?.call(page);

    expect(page.data).toMatchObject({ alreadyScheduled: true, canOfferCandidates: false });
    expect(api.submitAppointmentCandidates).not.toHaveBeenCalled();
  });
});

function slot() {
  return {
    date: "2030-08-10",
    startsAt: "09:00",
    endsAt: "10:00",
    holdDate: "2030-08-10",
    holdExpiresAt: "08:30"
  };
}

function createPageContext(overrides: Record<string, unknown> = {}) {
  const page = {
    data: {
      id: "case-slot-001",
      caseItem: null,
      appointment: null,
      slots: [slot(), slot(), slot()],
      canOfferCandidates: false,
      alreadyScheduled: false,
      submissionKey: "",
      submitting: false,
      ...overrides
    },
    setData(values: Record<string, unknown>) {
      Object.assign(this.data, values);
    }
  };

  return page;
}
