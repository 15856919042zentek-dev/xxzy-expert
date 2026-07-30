import { describe, expect, it } from "vitest";
import { buildServer } from "../server/src/app";
import type { ConsultationCase, ExpertActionCallback, TimelineItem } from "../server/src/domain/contracts";
import type { DoctorClient } from "../server/src/integrations/doctor-client";
import { createRepository } from "../server/src/repositories/memory";
import { makeCase } from "./helpers/cases";

const sessionHeaders = { authorization: "Bearer dev-expert-session-token" };
const internalHeaders = {
  "x-internal-service-token": "expert-internal-test-token"
};

describe("expert appointment candidates over HTTP", () => {
  it("offers RFC3339 Z and offset candidates, normalizes them, and calls doctor once", async () => {
    const fixture = createCandidateServer();

    try {
      const response = await offerCandidates(fixture.app, "offer-offset-001", [
        candidate("2030-07-30T09:00:00+08:00", "2030-07-30T10:00:00+08:00", "2030-07-30T08:30:00+08:00"),
        candidate("2030-07-31T02:00:00.000Z", "2030-07-31T03:00:00.000Z", "2030-07-31T01:30:00.000Z")
      ]);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: "pending_doctor_schedule" });
      expect(fixture.callbacks).toHaveLength(1);
      expect(fixture.callbacks[0]).toMatchObject({
        type: "offer_appointment_candidates",
        appointmentCandidates: [
          { startsAt: "2030-07-30T01:00:00.000Z", endsAt: "2030-07-30T02:00:00.000Z", status: "held" },
          { startsAt: "2030-07-31T02:00:00.000Z", endsAt: "2030-07-31T03:00:00.000Z", status: "held" }
        ]
      });
    } finally {
      await fixture.app.close();
    }
  });

  it("accepts appointmentCandidates payload used by the doctor integration runner", async () => {
    const fixture = createCandidateServer();

    try {
      const response = await offerCandidates(
        fixture.app,
        "offer-contract-alias-001",
        [candidate("2030-07-30T09:00:00+08:00", "2030-07-30T10:00:00+08:00", "2030-07-30T08:30:00+08:00")],
        "case-candidate-001",
        "appointmentCandidates"
      );

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: "pending_doctor_schedule" });
      expect(fixture.callbacks[0]).toMatchObject({
        type: "offer_appointment_candidates",
        appointmentCandidates: [{ startsAt: "2030-07-30T01:00:00.000Z", endsAt: "2030-07-30T02:00:00.000Z" }]
      });
    } finally {
      await fixture.app.close();
    }
  });

  it("rejects invalid counts, overlapping input, and conflicts with another held slot", async () => {
    const fixture = createCandidateServer({
      seedCases: [
        makeCase({ id: "case-candidate-001", status: "expert_accepted" }),
        makeCase({ id: "case-candidate-002", status: "expert_accepted" })
      ]
    });

    try {
      const none = await offerCandidates(fixture.app, "offer-invalid-count", []);
      expect(none.statusCode).toBe(400);
      expect(none.json()).toMatchObject({ code: "APPOINTMENT_CANDIDATE_COUNT_INVALID" });

      const overlap = await offerCandidates(fixture.app, "offer-input-overlap", [
        candidate("2030-08-01T09:00:00Z", "2030-08-01T10:00:00Z", "2030-08-01T08:30:00Z"),
        candidate("2030-08-01T09:30:00Z", "2030-08-01T10:30:00Z", "2030-08-01T08:30:00Z")
      ]);
      expect(overlap.statusCode).toBe(409);
      expect(overlap.json()).toMatchObject({ code: "APPOINTMENT_CANDIDATE_OVERLAP" });

      expect((await offerCandidates(fixture.app, "offer-first", [
        candidate("2030-08-02T09:00:00Z", "2030-08-02T10:00:00Z", "2030-08-02T08:30:00Z")
      ])).statusCode).toBe(200);

      const conflict = await offerCandidates(fixture.app, "offer-conflict", [
        candidate("2030-08-02T09:30:00Z", "2030-08-02T10:30:00Z", "2030-08-02T08:30:00Z")
      ], "case-candidate-002");
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json()).toMatchObject({ code: "APPOINTMENT_CANDIDATE_CONFLICT" });
    } finally {
      await fixture.app.close();
    }
  });

  it("rejects candidate submission outside the accepted state without reserving a slot", async () => {
    const fixture = createCandidateServer({
      seedCases: [makeCase({ id: "case-candidate-001", status: "pending_doctor_schedule" })]
    });

    try {
      const response = await offerCandidates(fixture.app, "offer-wrong-status-001", [
        candidate("2030-08-02T09:00:00Z", "2030-08-02T10:00:00Z", "2030-08-02T08:30:00Z")
      ]);

      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: "EXPERT_ACTION_INVALID" });
      expect((fixture.repository as unknown as { appointmentCandidates: unknown[] }).appointmentCandidates).toHaveLength(0);
      expect(fixture.callbacks).toHaveLength(0);
    } finally {
      await fixture.app.close();
    }
  });

  it("retries a failed doctor callback with the same candidate offer without creating another batch", async () => {
    const fixture = createCandidateServer({ doctorAvailable: false });
    const slots = [candidate("2030-08-03T09:00:00Z", "2030-08-03T10:00:00Z", "2030-08-03T08:30:00Z")];

    try {
      const failed = await offerCandidates(fixture.app, "offer-retry-001", slots);
      expect(failed.statusCode).toBe(503);
      expect(fixture.callbacks).toHaveLength(1);

      fixture.setDoctorAvailable(true);
      const retried = await offerCandidates(fixture.app, "offer-retry-001", slots);
      expect(retried.statusCode).toBe(200);
      expect(fixture.callbacks).toHaveLength(2);
      expect((fixture.repository as unknown as { appointmentCandidates: unknown[] }).appointmentCandidates).toHaveLength(1);
    } finally {
      await fixture.app.close();
    }
  });

  it("atomically books at most one held candidate and replays the same book request", async () => {
    const fixture = createCandidateServer();

    try {
      const offered = await offerCandidates(fixture.app, "offer-book-001", [
        candidate("2030-08-04T09:00:00Z", "2030-08-04T10:00:00Z", "2030-08-04T08:30:00Z")
      ]);
      const candidateId = (offered.json() as { appointmentCandidates: Array<{ id: string }> }).appointmentCandidates[0]?.id;
      expect(candidateId).toBeTruthy();

      const keys = ["book-concurrent-a", "book-concurrent-b"];
      const [first, second] = await Promise.all(keys.map((key) => bookCandidate(fixture.app, candidateId!, key)));
      const responses = [first, second];
      expect(responses.filter((response) => response.statusCode === 200)).toHaveLength(1);
      expect(responses.find((response) => response.statusCode === 409)?.json()).toMatchObject({
        code: "APPOINTMENT_CANDIDATE_UNAVAILABLE"
      });

      const successfulIndex = responses.findIndex((response) => response.statusCode === 200);
      const replay = await bookCandidate(fixture.app, candidateId!, keys[successfulIndex]!);
      expect(replay.statusCode).toBe(200);
      expect(replay.json()).toMatchObject({ duplicate: true, candidate: { status: "booked" } });

      const storedCase = fixture.repository.cases.find((item) => item.id === "case-candidate-001");
      expect(storedCase).toMatchObject({ status: "scheduled", appointment: { candidateId } });
      const opinionPayload = {
        diagnosisSuggestion: "候选锁定后可提交建议",
        examinationSuggestion: "复查血压与血糖",
        treatmentSuggestion: "继续基层随访",
        riskNotice: "出现胸痛及时就诊",
        followUpSuggestion: "两周后复诊"
      };
      const opinion = await fixture.app.inject({
        method: "POST",
        url: "/api/cases/case-candidate-001/expert-opinion",
        headers: { ...sessionHeaders, "x-idempotency-key": "opinion-book-001" },
        payload: opinionPayload
      });
      expect(opinion.statusCode).toBe(200);
      expect(opinion.json()).toMatchObject({
        status: "pending_doctor_confirm",
        expertOpinion: opinionPayload
      });
      expect(fixture.callbacks.at(-1)).toMatchObject({ type: "submit_opinion", opinion: opinionPayload });

      const opinionReplay = await fixture.app.inject({
        method: "POST",
        url: "/api/cases/case-candidate-001/expert-opinion",
        headers: { ...sessionHeaders, "x-idempotency-key": "opinion-book-001" },
        payload: opinionPayload
      });
      expect(opinionReplay.statusCode).toBe(200);
      expect(opinionReplay.json()).toMatchObject({ doctorResult: { duplicate: true } });
      expect(fixture.callbacks).toHaveLength(2);
    } finally {
      await fixture.app.close();
    }
  });

  it("expires held candidates and releases a booked candidate only for its case", async () => {
    const fixture = createCandidateServer();

    try {
      const offered = await offerCandidates(fixture.app, "offer-release-001", [
        candidate("2030-08-05T09:00:00Z", "2030-08-05T10:00:00Z", "2030-08-05T08:30:00Z")
      ]);
      const candidateId = (offered.json() as { appointmentCandidates: Array<{ id: string }> }).appointmentCandidates[0]!.id;
      expect((await bookCandidate(fixture.app, candidateId, "book-release-001")).statusCode).toBe(200);

      const mismatch = await releaseCandidate(fixture.app, candidateId, "case-other", "release-mismatch-001");
      expect(mismatch.statusCode).toBe(409);
      expect(mismatch.json()).toMatchObject({ code: "APPOINTMENT_CANDIDATE_CASE_MISMATCH" });

      const released = await releaseCandidate(fixture.app, candidateId, "case-candidate-001", "release-ok-001");
      expect(released.statusCode).toBe(200);
      expect(released.json()).toMatchObject({ candidate: { status: "released" }, duplicate: false });

      const releasedCase = fixture.repository.cases.find((item) => item.id === "case-candidate-001");
      expect(releasedCase).toMatchObject({ status: "expert_accepted" });
      expect(releasedCase?.appointment).toBeUndefined();

      const reoffered = await offerCandidates(fixture.app, "offer-after-release-001", [
        candidate("2030-08-05T11:00:00Z", "2030-08-05T12:00:00Z", "2030-08-05T10:30:00Z")
      ]);
      expect(reoffered.statusCode).toBe(200);
      expect(reoffered.json()).toMatchObject({ status: "pending_doctor_schedule" });
      const replacementCandidateId = (reoffered.json() as { appointmentCandidates: Array<{ id: string }> })
        .appointmentCandidates[0]!.id;
      expect((await bookCandidate(fixture.app, replacementCandidateId, "book-after-release-001")).statusCode).toBe(200);
      expect(fixture.repository.cases.find((item) => item.id === "case-candidate-001")).toMatchObject({
        status: "scheduled",
        appointment: { candidateId: replacementCandidateId }
      });

      const replay = await releaseCandidate(fixture.app, candidateId, "case-candidate-001", "release-ok-001");
      expect(replay.statusCode).toBe(200);
      expect(replay.json()).toMatchObject({ candidate: { status: "released" }, duplicate: true });

      const repeatedRelease = await releaseCandidate(fixture.app, candidateId, "case-candidate-001", "release-repeated-001");
      expect(repeatedRelease.statusCode).toBe(200);
      expect(repeatedRelease.json()).toMatchObject({ candidate: { status: "released" }, duplicate: true });
    } finally {
      await fixture.app.close();
    }
  });

  it("marks an expired held candidate and refuses to book it", async () => {
    const fixture = createCandidateServer();

    try {
      const offered = await offerCandidates(fixture.app, "offer-expired-001", [
        candidate("2030-08-06T09:00:00Z", "2030-08-06T10:00:00Z", "2030-08-06T08:30:00Z")
      ]);
      const candidateId = (offered.json() as { appointmentCandidates: Array<{ id: string }> }).appointmentCandidates[0]!.id;
      const stored = (fixture.repository as unknown as {
        appointmentCandidates: Array<{ id: string; holdExpiresAt: string }>;
      }).appointmentCandidates.find((item) => item.id === candidateId)!;
      stored.holdExpiresAt = "2000-01-01T00:00:00.000Z";

      const response = await bookCandidate(fixture.app, candidateId, "book-expired-001");

      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ code: "APPOINTMENT_CANDIDATE_EXPIRED" });
      expect(fixture.repository.cases.find((item) => item.id === "case-candidate-001")).toMatchObject({
        status: "pending_doctor_schedule"
      });
    } finally {
      await fixture.app.close();
    }
  });
});

function createCandidateServer(options: { seedCases?: ConsultationCase[]; doctorAvailable?: boolean } = {}) {
  const repository = createRepository({
    seedCases: options.seedCases ?? [makeCase({ id: "case-candidate-001", status: "expert_accepted" })]
  });
  const callbacks: ExpertActionCallback[] = [];
  let doctorAvailable = options.doctorAvailable ?? true;
  const doctorClient: DoctorClient = {
    async sendExpertAction(caseId, callback) {
      callbacks.push(callback);
      if (!doctorAvailable) {
        return { ok: false, status: 503, errorCode: "DOCTOR_API_UNAVAILABLE" };
      }

      const current = repository.cases.find((item) => item.id === caseId)!;
      const isOpinion = callback.type === "submit_opinion";
      const status: ConsultationCase["status"] = isOpinion ? "pending_doctor_confirm" : "pending_doctor_schedule";
      const timelineItem: TimelineItem = {
        id: `timeline-${callback.actionId}`,
        status,
        label: isOpinion ? "专家已提交会诊建议" : "专家已提供候选时段",
        actorRole: "expert",
        actorName: "联调专家",
        at: "2030-07-29T00:00:00.000Z"
      };
      return {
        ok: true,
        status: 200,
        case: {
          ...current,
          status,
          ...(isOpinion
            ? {
                expertOpinion: {
                  id: `opinion-${caseId}`,
                  caseId,
                  expertId: callback.expertId,
                  ...callback.opinion!,
                  submittedAt: "2030-07-29T00:00:00.000Z"
                }
              }
            : { appointmentCandidates: callback.appointmentCandidates }),
          timeline: [...current.timeline, timelineItem]
        } as ConsultationCase,
        timelineItem,
        duplicate: false
      };
    },
    async getCase() {
      return undefined;
    },
    async listCases() {
      return [];
    }
  };

  return {
    repository,
    callbacks,
    app: buildServer(repository, { doctorClient, internalServiceToken: internalHeaders["x-internal-service-token"] }),
    setDoctorAvailable(value: boolean) {
      doctorAvailable = value;
    }
  };
}

function candidate(startsAt: string, endsAt: string, holdExpiresAt: string) {
  return { startsAt, endsAt, holdExpiresAt };
}

function offerCandidates(
  app: ReturnType<typeof buildServer>,
  idempotencyKey: string,
  candidates: ReturnType<typeof candidate>[],
  caseId = "case-candidate-001",
  payloadKey: "candidates" | "appointmentCandidates" = "candidates"
) {
  return app.inject({
    method: "POST",
    url: `/api/cases/${caseId}/appointment-candidates`,
    headers: { ...sessionHeaders, "x-idempotency-key": idempotencyKey },
    payload: { [payloadKey]: candidates }
  });
}

function bookCandidate(app: ReturnType<typeof buildServer>, candidateId: string, idempotencyKey: string) {
  return app.inject({
    method: "POST",
    url: `/api/internal/appointment-candidates/${candidateId}/book`,
    headers: { ...internalHeaders, "x-idempotency-key": idempotencyKey },
    payload: { caseId: "case-candidate-001", doctorId: "doctor-001", selectionId: "selection-001" }
  });
}

function releaseCandidate(app: ReturnType<typeof buildServer>, candidateId: string, caseId: string, idempotencyKey: string) {
  return app.inject({
    method: "POST",
    url: `/api/internal/appointment-candidates/${candidateId}/release`,
    headers: { ...internalHeaders, "x-idempotency-key": idempotencyKey },
    payload: { caseId, doctorId: "doctor-001", releaseId: "release-001" }
  });
}
