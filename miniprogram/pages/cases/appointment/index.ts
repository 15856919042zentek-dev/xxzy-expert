import { getCase, submitAppointmentCandidates } from "../../../services/api";
import type { AppointmentCandidateInput, ConsultationCase } from "../../../types/contracts";
import { canStartAction, formatActionError } from "../../../utils/action-feedback";

interface SlotDraft {
  date: string;
  startsAt: string;
  endsAt: string;
  holdDate: string;
  holdExpiresAt: string;
}

type SlotField = keyof SlotDraft;

Page({
  data: {
    id: "",
    caseItem: null as ConsultationCase | null,
    appointment: null as ConsultationCase["appointment"] | null,
    slots: createDefaultSlots() as SlotDraft[],
    canOfferCandidates: false,
    alreadyScheduled: false,
    loading: true,
    error: "",
    submissionKey: "",
    submitting: false
  },
  onLoad(options) {
    const id = options["id"];
    if (typeof id === "string") {
      this.setData({ id });
      void this.loadCase(id);
    }
  },
  async loadCase(id: string) {
    this.setData({ loading: true, error: "" });
    try {
      const caseItem = await getCase(id);
      const appointment = caseItem.appointment ?? null;
      const canOfferCandidates = caseItem.status === "expert_accepted" && !appointment;
      this.setData({
        caseItem,
        appointment,
        canOfferCandidates,
        alreadyScheduled: Boolean(appointment),
        slots: canOfferCandidates ? this.data.slots : [],
        error: ""
      });
    } catch {
      this.setData({ error: "病例资料加载失败，请重试" });
    } finally {
      this.setData({ loading: false });
    }
  },
  onSlotChange(event: WechatMiniprogram.PickerChange) {
    const index = Number(event.currentTarget.dataset.index);
    const field = event.currentTarget.dataset.field as SlotField;
    const value = event.detail.value as string;
    if (!Number.isInteger(index) || !isSlotField(field) || typeof value !== "string") {
      return;
    }

    this.setData({
      slots: this.data.slots.map((slot, slotIndex) => (slotIndex === index ? { ...slot, [field]: value } : slot)),
      submissionKey: ""
    });
  },
  addSlot() {
    if (this.data.slots.length >= 5) {
      wx.showToast({ title: "最多提供 5 个候选时段", icon: "none" });
      return;
    }
    this.setData({ slots: [...this.data.slots, createSlot(this.data.slots.length)], submissionKey: "" });
  },
  removeSlot(event: WechatMiniprogram.BaseEvent) {
    if (this.data.slots.length <= 1) {
      wx.showToast({ title: "请至少保留 1 个候选时段", icon: "none" });
      return;
    }
    const index = Number(event.currentTarget.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= this.data.slots.length) {
      return;
    }
    this.setData({ slots: this.data.slots.filter((_, slotIndex) => slotIndex !== index), submissionKey: "" });
  },
  async submitCandidates() {
    if (!this.data.canOfferCandidates) {
      wx.showToast({ title: "当前无需提供候选时段", icon: "none" });
      return;
    }
    const candidates = toCandidateInputs(this.data.slots);
    if (!candidates) {
      wx.showToast({ title: "请检查候选时段和保留截止时间", icon: "none" });
      return;
    }
    if (!canStartAction(this.data.submitting)) return;

    const submissionKey = this.data.submissionKey || `offer-${this.data.id}-${Date.now()}`;
    this.setData({ submitting: true, submissionKey });
    try {
      await submitAppointmentCandidates(this.data.id, candidates, submissionKey);
      wx.showToast({ title: "候选时段已提交" });
      wx.navigateBack();
    } catch (error) {
      wx.showToast({ title: formatActionError(error), icon: "none" });
    } finally {
      this.setData({ submitting: false });
    }
  }
});

function createDefaultSlots() {
  return [createSlot(0), createSlot(1), createSlot(2)];
}

function createSlot(index: number): SlotDraft {
  const date = formatDate(addDays(new Date(), index + 1));
  const hour = 9 + index;
  return {
    date,
    startsAt: `${String(hour).padStart(2, "0")}:00`,
    endsAt: `${String(hour + 1).padStart(2, "0")}:00`,
    holdDate: date,
    holdExpiresAt: `${String(Math.max(hour - 1, 0)).padStart(2, "0")}:30`
  };
}

function toCandidateInputs(slots: SlotDraft[]): AppointmentCandidateInput[] | undefined {
  if (slots.length < 1 || slots.length > 5) {
    return undefined;
  }
  const offset = timeZoneOffset();
  const candidates = slots.map((slot) => ({
    startsAt: `${slot.date}T${slot.startsAt}:00${offset}`,
    endsAt: `${slot.date}T${slot.endsAt}:00${offset}`,
    holdExpiresAt: `${slot.holdDate}T${slot.holdExpiresAt}:00${offset}`
  }));
  return candidates.every((candidate) => isValidCandidate(candidate)) ? candidates : undefined;
}

function isValidCandidate(candidate: AppointmentCandidateInput) {
  const startsAt = Date.parse(candidate.startsAt);
  const endsAt = Date.parse(candidate.endsAt);
  const holdExpiresAt = Date.parse(candidate.holdExpiresAt);
  return !Number.isNaN(startsAt) && startsAt < endsAt && holdExpiresAt < startsAt && holdExpiresAt > Date.now();
}

function timeZoneOffset() {
  const offsetMinutes = -new Date().getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absolute = Math.abs(offsetMinutes);
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function formatDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function isSlotField(value: string): value is SlotField {
  return ["date", "startsAt", "endsAt", "holdDate", "holdExpiresAt"].includes(value);
}
