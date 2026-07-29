import { describe, expect, it } from "vitest";
import {
  EXPERT_CASE_STATUSES,
  applyExpertAction,
  assertNoVideoFields,
  summarizeWorkbench
} from "../server/src/domain/workflow";
import { makeCase } from "./helpers/cases";

describe("expert consultation workflow", () => {
  it("keeps expert-facing statuses aligned with the MVP contract", () => {
    expect(EXPERT_CASE_STATUSES).toEqual([
      "expert_invited",
      "needs_more_info",
      "expert_accepted",
      "pending_doctor_schedule",
      "scheduled",
      "pending_expert_opinion",
      "pending_doctor_confirm",
      "completed",
      "archived",
      "expert_declined"
    ]);
  });

  it("summarizes doctor-pushed pending invites for the workbench", () => {
    const summary = summarizeWorkbench([
      makeCase({ id: "case-1", status: "expert_invited", priority: "urgent" }),
      makeCase({ id: "case-2", status: "pending_expert_opinion" }),
      makeCase({
        id: "case-3",
        status: "scheduled",
        appointment: {
          id: "appointment-workbench-001",
          candidateId: "candidate-workbench-001",
          scheduledAt: "2030-08-01T01:00:00.000Z",
          endsAt: "2030-08-01T02:00:00.000Z",
          confirmedByDoctorId: "doctor-001"
        }
      })
    ]);

    expect(summary.pendingInvites).toHaveLength(1);
    expect(summary.pendingInvites[0]?.id).toBe("case-1");
    expect(summary.scheduledAppointments).toHaveLength(1);
    expect(summary.scheduledAppointments[0]?.appointment?.candidateId).toBe("candidate-workbench-001");
    expect(summary.todoCounts).toEqual({
      pendingReview: 1,
      scheduled: 1,
      pendingOpinion: 1,
      needsMoreInfo: 0
    });
  });

  it("allows expert pre-review actions only from the invited state", () => {
    const invited = makeCase({ status: "expert_invited" });

    expect(applyExpertAction(invited, { type: "request_more_info", note: "请补充近期血糖记录" }).status).toBe(
      "needs_more_info"
    );
    expect(applyExpertAction(invited, { type: "accept" }).status).toBe("expert_accepted");
    expect(applyExpertAction(invited, { type: "decline", reason: "当前排班无法接诊" }).status).toBe(
      "expert_declined"
    );

    expect(() => applyExpertAction(makeCase({ status: "scheduled" }), { type: "accept" })).toThrow(
      "Only expert_invited cases can be pre-reviewed"
    );
  });

  it("moves an accepted case to doctor scheduling when the expert offers candidates", () => {
    const candidates = [
      {
        id: "candidate-workflow-001",
        caseId: "case-test",
        expertId: "expert-001",
        startsAt: "2030-08-01T01:00:00.000Z",
        endsAt: "2030-08-01T02:00:00.000Z",
        holdExpiresAt: "2030-08-01T00:30:00.000Z",
        status: "held" as const,
        createdAt: "2030-07-29T00:00:00.000Z"
      }
    ];
    const scheduled = applyExpertAction(makeCase({ status: "expert_accepted" }), {
      type: "offer_appointment_candidates",
      candidates
    });

    expect(scheduled.status).toBe("pending_doctor_schedule");
    expect(scheduled.appointmentCandidates).toEqual(candidates);
    expect(assertNoVideoFields(scheduled.appointmentCandidates ?? {})).toBe(true);

    expect(() =>
      applyExpertAction(makeCase({ status: "scheduled" }), {
        type: "offer_appointment_candidates",
        candidates
      })
    ).toThrow("Only accepted cases can offer appointment candidates");
  });

  it("submits structured expert opinion from scheduled or pending opinion states", () => {
    const result = applyExpertAction(makeCase({ status: "scheduled" }), {
      type: "submit_opinion",
      opinion: {
        diagnosisSuggestion: "考虑慢病控制不佳，建议结合近期检查综合判断。",
        examinationSuggestion: "复查空腹血糖、糖化血红蛋白。",
        treatmentSuggestion: "根据线下医生评估调整用药方案。",
        referralSuggestion: "若症状加重，建议转上级医院进一步评估。",
        riskNotice: "注意低血糖和感染风险。",
        followUpSuggestion: "两周后随访血糖记录。"
      }
    });

    expect(result.status).toBe("pending_doctor_confirm");
    expect(result.expertOpinion?.treatmentSuggestion).toContain("线下医生");
  });
});
