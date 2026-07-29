import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { buildServer } from "../server/src/app";
import type { ConsultationCase, ExpertActionCallback, ExpertInvitationDelivery, TimelineItem } from "../server/src/domain/contracts";
import type { DoctorClient } from "../server/src/integrations/doctor-client";
import { createRepository } from "../server/src/repositories/memory";
import { formatActionError } from "../miniprogram/utils/action-feedback";
import { makeCase } from "./helpers/cases";

describe("expert invitation lifecycle over HTTP", () => {
  it("persists doctor-confirmed more-info and accept states across re-delivery", async () => {
    const repository = createRepository({ seedCases: [] });
    const doctorCases = new Map<string, ConsultationCase>();
    const callbacks: ExpertActionCallback[] = [];
    const doctorClient = createLifecycleDoctorClient(doctorCases, callbacks);
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      doctorClient
    });
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const sessionHeaders = {
      authorization: `Bearer ${repository.session.token}`,
      "content-type": "application/json"
    };

    try {
      const initialDelivery = invitationDelivery("case-http-lifecycle", "invite-http-initial");
      expect(await deliverInvitation(baseUrl, initialDelivery, "delivery-initial")).toMatchObject({ status: "queued" });

      const requestMoreInfo = await fetch(`${baseUrl}/api/cases/${initialDelivery.caseId}/request-more-info`, {
        method: "POST",
        headers: sessionHeaders,
        body: JSON.stringify({ note: "请补充近期化验结果" })
      });
      expect(requestMoreInfo.status).toBe(200);
      expect(await requestMoreInfo.json()).toMatchObject({ status: "needs_more_info" });

      const waitingWorkbench = await fetch(`${baseUrl}/api/workbench`, { headers: sessionHeaders });
      expect(await waitingWorkbench.json()).toMatchObject({
        pendingInvites: [],
        todoCounts: { needsMoreInfo: 1 }
      });
      const waitingList = await fetch(`${baseUrl}/api/cases?status=needs_more_info`, { headers: sessionHeaders });
      expect(await waitingList.json()).toMatchObject({ items: [expect.objectContaining({ id: initialDelivery.caseId, status: "needs_more_info" })] });

      const resubmitted = invitationDelivery(initialDelivery.caseId, "invite-http-resubmitted", {
        attachments: [
          ...initialDelivery.attachments,
          {
            id: "att-http-lab",
            type: "lab_report",
            name: "补充化验单.pdf",
            uploadedBy: "doctor-http",
            uploadedAt: "2026-07-29T10:00:00.000Z"
          }
        ]
      });
      expect(await deliverInvitation(baseUrl, resubmitted, "delivery-resubmitted")).toMatchObject({ status: "queued" });

      const refreshedInvites = await fetch(`${baseUrl}/api/cases?status=expert_invited`, { headers: sessionHeaders });
      expect(await refreshedInvites.json()).toMatchObject({ items: [expect.objectContaining({ id: initialDelivery.caseId, status: "expert_invited" })] });

      const emptyJsonBody = await fetch(`${baseUrl}/api/cases/${initialDelivery.caseId}/accept`, {
        method: "POST",
        headers: sessionHeaders
      });
      expect(emptyJsonBody.status).toBe(400);
      expect(await emptyJsonBody.json()).toMatchObject({ code: "FST_ERR_CTP_EMPTY_JSON_BODY" });

      const accepted = await fetch(`${baseUrl}/api/cases/${initialDelivery.caseId}/accept`, {
        method: "POST",
        headers: { ...sessionHeaders, "x-idempotency-key": "accept-http-lifecycle" },
        body: "{}"
      });
      expect(accepted.status).toBe(200);
      expect(await accepted.json()).toMatchObject({ status: "expert_accepted" });
      expect(callbacks.map((item) => item.type)).toEqual(["request_more_info", "accept"]);

      const reenteredList = await fetch(`${baseUrl}/api/cases?status=expert_accepted`, { headers: sessionHeaders });
      expect(await reenteredList.json()).toMatchObject({ items: [expect.objectContaining({ id: initialDelivery.caseId, status: "expert_accepted" })] });

      const replayed = await fetch(`${baseUrl}/api/cases/${initialDelivery.caseId}/accept`, {
        method: "POST",
        headers: { ...sessionHeaders, "x-idempotency-key": "accept-http-lifecycle" },
        body: "{}"
      });
      expect(replayed.status).toBe(200);
      expect(await replayed.json()).toMatchObject({ doctorResult: { duplicate: true } });

      const alreadyHandled = await fetch(`${baseUrl}/api/cases/${initialDelivery.caseId}/accept`, {
        method: "POST",
        headers: { ...sessionHeaders, "x-idempotency-key": "accept-http-lifecycle-again" },
        body: "{}"
      });
      expect(alreadyHandled.status).toBe(409);
      expect(formatActionError({ statusCode: alreadyHandled.status })).toBe("该操作已处理，请刷新后查看最新状态");
    } finally {
      await app.close();
    }
  });
});

function invitationDelivery(
  caseId: string,
  invitationId: string,
  overrides: Partial<ExpertInvitationDelivery> = {}
): ExpertInvitationDelivery {
  return {
    invitationId,
    caseId,
    caseNo: "S5-EXPERT-HTTP-001",
    expertId: "expert-001",
    priority: "normal",
    patient: { name: "脱敏患者", gender: "未知", age: 45 },
    chiefComplaint: "需要专家评估的脱敏病情",
    consultationPurpose: "验证专家端完整状态流",
    attachments: [
      {
        id: "att-http-consent",
        type: "consultation_consent",
        name: "会诊同意书.pdf",
        uploadedBy: "doctor-http",
        uploadedAt: "2026-07-29T09:00:00.000Z"
      }
    ],
    invitedAt: "2026-07-29T09:05:00.000Z",
    ...overrides
  };
}

async function deliverInvitation(baseUrl: string, payload: ExpertInvitationDelivery, idempotencyKey: string) {
  const response = await fetch(`${baseUrl}/api/internal/invitations`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-internal-service-token": "test-internal-token",
      "x-idempotency-key": idempotencyKey
    },
    body: JSON.stringify(payload)
  });

  expect(response.status).toBe(201);
  return response.json();
}

function createLifecycleDoctorClient(
  doctorCases: Map<string, ConsultationCase>,
  callbacks: ExpertActionCallback[]
): DoctorClient {
  return {
    async sendExpertAction(caseId, callback) {
      callbacks.push(callback);
      const current = doctorCases.get(caseId) ?? makeCase({ id: caseId });
      const status = callback.type === "request_more_info" ? "needs_more_info" : "expert_accepted";
      const timelineItem: TimelineItem = {
        id: `timeline-${callback.type}-${callbacks.length}`,
        status,
        label: callback.type === "request_more_info" ? "专家要求补充资料" : "专家已接受邀约",
        actorRole: "expert",
        actorName: "联调专家",
        at: "2026-07-29T10:05:00.000Z"
      };
      const nextCase: ConsultationCase = {
        ...current,
        status,
        ...(callback.type === "accept" ? { acceptedExpertId: callback.expertId } : {}),
        timeline: [...current.timeline, timelineItem]
      };
      doctorCases.set(caseId, nextCase);

      return {
        ok: true,
        status: 200,
        case: nextCase,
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
}
