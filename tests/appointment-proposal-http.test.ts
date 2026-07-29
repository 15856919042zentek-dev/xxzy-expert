import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { buildServer } from "../server/src/app";
import type { ConsultationCase, ExpertActionCallback, TimelineItem } from "../server/src/domain/contracts";
import type { DoctorClient } from "../server/src/integrations/doctor-client";
import { createRepository } from "../server/src/repositories/memory";
import { makeCase } from "./helpers/cases";

describe("appointment proposal confirmation over HTTP", () => {
  for (const scheduledAt of ["2026-07-29T10:00:00.000Z", "2026-07-29T18:00:00.000+08:00"]) {
    it(`confirms the doctor proposal unchanged when scheduledAt is ${scheduledAt}`, async () => {
      const proposal = { proposalId: `proposal-${scheduledAt}`, scheduledAt, preparationNote: "请准备近期检查结果" };
      const { callbacks, baseUrl, close } = await createProposalServer(proposal);

      try {
        const loaded = await fetch(`${baseUrl}/api/cases/case-appointment-proposal`, {
          headers: { authorization: "Bearer dev-expert-session-token" }
        });
        expect(await loaded.json()).toMatchObject({ appointmentProposal: proposal });

        const confirmed = await confirmProposal(baseUrl, proposal);
        expect(confirmed.status).toBe(200);
        expect(await confirmed.json()).toMatchObject({
          status: "scheduled",
          appointment: { proposalId: proposal.proposalId, scheduledAt: proposal.scheduledAt, preparationNote: proposal.preparationNote }
        });
        expect(callbacks).toHaveLength(1);
        expect(callbacks[0]).toMatchObject({
          type: "confirm_appointment",
          appointment: {
            proposalId: proposal.proposalId,
            scheduledAt: proposal.scheduledAt,
            preparationNote: proposal.preparationNote
          }
        });
      } finally {
        await close();
      }
    });
  }

  it("refuses confirmation when the doctor has not submitted a proposal", async () => {
    const { callbacks, baseUrl, close } = await createProposalServer(undefined);

    try {
      const response = await confirmProposal(baseUrl, {
        proposalId: "proposal-missing",
        scheduledAt: "2026-07-29T10:00:00.000Z",
        preparationNote: "不应提交"
      });

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "APPOINTMENT_PROPOSAL_REQUIRED" });
      expect(callbacks).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("returns a business conflict instead of 502 when the proposal details differ", async () => {
    const proposal = {
      proposalId: "proposal-match-required",
      scheduledAt: "2026-07-29T10:00:00.000Z",
      preparationNote: "请准备近期检查结果"
    };
    const { callbacks, baseUrl, close } = await createProposalServer(proposal);

    try {
      const response = await confirmProposal(baseUrl, { ...proposal, scheduledAt: "2026-07-29T11:00:00.000Z" });

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({ code: "APPOINTMENT_PROPOSAL_MISMATCH" });
      expect(callbacks).toHaveLength(0);
    } finally {
      await close();
    }
  });

  it("keeps a doctor proposal conflict as a client-visible 409", async () => {
    const proposal = {
      proposalId: "proposal-expired",
      scheduledAt: "2026-07-29T10:00:00.000Z",
      preparationNote: "请准备近期检查结果"
    };
    const { baseUrl, close } = await createProposalServer(proposal, {
      async sendExpertAction() {
        return {
          ok: false,
          status: 409,
          errorCode: "APPOINTMENT_PROPOSAL_EXPIRED",
          errorMessage: "预约提议已变更"
        } as never;
      }
    });

    try {
      const response = await confirmProposal(baseUrl, proposal);

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        code: "APPOINTMENT_PROPOSAL_CONFLICT",
        message: "预约提议已变更或失效，请刷新后重新确认"
      });
    } finally {
      await close();
    }
  });

  it("keeps a doctor appointment time rejection as a client-visible 400", async () => {
    const proposal = {
      proposalId: "proposal-invalid-time",
      scheduledAt: "2026-07-29T10:00:00.000Z",
      preparationNote: "请准备近期检查结果"
    };
    const { baseUrl, close } = await createProposalServer(proposal, {
      async sendExpertAction() {
        return {
          ok: false,
          status: 400,
          errorCode: "APPOINTMENT_TIME_INVALID",
          errorMessage: "预约时间格式不合法"
        } as never;
      }
    });

    try {
      const response = await confirmProposal(baseUrl, proposal);

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        code: "APPOINTMENT_TIME_INVALID",
        message: "预约提议时间格式无效，请刷新后重新确认"
      });
    } finally {
      await close();
    }
  });
});

async function createProposalServer(
  proposal: { proposalId: string; scheduledAt: string; preparationNote?: string } | undefined,
  overrides: Partial<DoctorClient> = {}
) {
  const proposalCase = withProposal(makeCase({ id: "case-appointment-proposal", status: "expert_accepted" }), proposal);
  const repository = createRepository({ seedCases: [proposalCase] });
  const callbacks: ExpertActionCallback[] = [];
  const doctorClient: DoctorClient = {
    async sendExpertAction(caseId, callback) {
      callbacks.push(callback);
      const appointment = callback.appointment as { proposalId?: string; scheduledAt: string; preparationNote?: string };
      const timelineItem: TimelineItem = {
        id: "timeline-appointment-confirmed",
        status: "scheduled",
        label: "专家已确认预约提议",
        actorRole: "expert",
        actorName: "联调专家",
        at: "2026-07-29T10:05:00.000Z"
      };
      return {
        ok: true,
        status: 200,
        case: {
          ...proposalCase,
          status: "scheduled",
          appointment: {
            id: "appointment-proposal",
            proposalId: appointment.proposalId,
            scheduledAt: appointment.scheduledAt,
            preparationNote: appointment.preparationNote,
            confirmedByExpertId: "expert-001"
          },
          timeline: [...proposalCase.timeline, timelineItem]
        } as ConsultationCase,
        timelineItem,
        duplicate: false
      };
    },
    async getCase() {
      return proposalCase;
    },
    async listCases() {
      return [];
    },
    ...overrides
  };
  const app = buildServer(repository, { doctorClient });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address() as AddressInfo;

  return {
    app,
    callbacks,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => app.close()
  };
}

function withProposal(
  caseItem: ConsultationCase,
  proposal: { proposalId: string; scheduledAt: string; preparationNote?: string } | undefined
) {
  return proposal ? ({ ...caseItem, appointmentProposal: proposal } as ConsultationCase) : caseItem;
}

function confirmProposal(baseUrl: string, proposal: { proposalId: string; scheduledAt: string; preparationNote?: string }) {
  return fetch(`${baseUrl}/api/cases/case-appointment-proposal/appointment`, {
    method: "POST",
    headers: {
      authorization: "Bearer dev-expert-session-token",
      "content-type": "application/json"
    },
    body: JSON.stringify(proposal)
  });
}
