import { describe, expect, it } from "vitest";
import { buildTestServer as buildServer } from "./helpers/app";
import { createRepository } from "../server/src/repositories/memory";
import { makeCase } from "./helpers/cases";

describe("Sprint 2 expert onboarding and persistence workflow", () => {
  it("claims invitations through admin and keeps admin status authoritative", async () => {
    const repository = createRepository();
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      adminClient: {
        async claimInvitation(inviteCode: string) {
          return {
            ok: true,
            status: 200,
            data: {
              invitation: {
              id: "admin-invite-001",
              inviteCode,
              expertId: "expert-001",
              expertName: "王明远",
              mobileMasked: "139****5678",
              source: "运营端入驻邀约",
              status: "claimed" as const,
              expiresAt: "2026-08-31T23:59:59+08:00"
            },
              expert: {
                ...repository.session.expert,
                status: "invited" as const,
                serviceStatus: "paused" as const
              }
            }
          };
        },
        async submitOnboardingProfile() {
          throw new Error("not used");
        },
        async getOnboardingStatus() {
          return { ok: false, status: 404, errorCode: "NOT_USED" };
        }
      }
    } as never);

    const response = await app.inject({
      method: "POST",
      url: "/api/expert-invitations/QYXY-2026/claim",
      headers: { "x-idempotency-key": "claim-key-001" }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      invitation: { id: "admin-invite-001", expertId: "expert-001", status: "claimed" },
      expert: { id: "expert-001", status: "invited", serviceStatus: "paused" }
    });
    expect(repository.session.expert).toMatchObject({ status: "invited", serviceStatus: "paused" });

    await app.close();
  });

  it("submits onboarding profile to admin and persists the local draft without activating locally", async () => {
    const repository = createRepository();
    const app = buildServer(repository, {
      internalServiceToken: "test-internal-token",
      adminClient: {
        async claimInvitation() {
          throw new Error("not used");
        },
        async submitOnboardingProfile(expertId: string, profile: unknown) {
          expect(expertId).toBe("expert-001");
          expect(profile).toMatchObject({
            name: "王明远",
            mobileMasked: "139****5678",
            hospital: "安徽省中医院",
            department: "内分泌科"
          });
          return {
            ok: true,
            status: 200,
            data: {
              ...repository.session.expert,
              status: "profile_submitted" as const,
              serviceStatus: "paused" as const
            }
          };
        },
        async getOnboardingStatus() {
          return { ok: false, status: 404, errorCode: "NOT_USED" };
        }
      }
    } as never);

    const response = await app.inject({
      method: "POST",
      url: "/api/experts/expert-001/profile",
      headers: { "x-idempotency-key": "profile-key-001" },
      payload: {
        hospital: "安徽省中医院",
        department: "内分泌科",
        title: "主任医师",
        specialties: ["糖尿病", "高血压"],
        availableSlots: ["周二 09:00-11:00"]
        , availabilityConsent: true
      }
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: "expert-001", status: "profile_submitted", serviceStatus: "paused" });
    expect(repository.session.expert.status).toBe("profile_submitted");
    expect((repository as never as { onboardingDrafts: unknown[] }).onboardingDrafts).toHaveLength(1);

    await app.close();
  });

  it("refreshes admin onboarding status when loading the workbench", async () => {
    const repository = createRepository();
    repository.session.expert.status = "under_review";
    repository.session.expert.serviceStatus = "paused";
    const app = buildServer(repository, {
      adminClient: {
        async claimInvitation() {
          throw new Error("not used");
        },
        async submitOnboardingProfile() {
          throw new Error("not used");
        },
        async getOnboardingStatus(expertId: string) {
          expect(expertId).toBe("expert-001");
          return {
            ok: true,
            status: 200,
            data: {
              status: "active" as const,
              serviceStatus: "available" as const
            }
          };
        }
      }
    } as never);

    const response = await app.inject({ method: "GET", url: "/api/workbench" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      expert: { id: "expert-001", status: "active", serviceStatus: "available" }
    });
    expect(repository.session.expert).toMatchObject({ status: "active", serviceStatus: "available" });

    await app.close();
  });

  it("records expert action receipts only after doctor callback succeeds", async () => {
    const repository = createRepository({ seedCases: [makeCase({ id: "case-action-receipt" })] });
    const app = buildServer(repository, {
      doctorClient: {
        async sendExpertAction(caseId) {
          return {
            ok: true,
            status: 200,
            case: makeCase({
              id: caseId,
              status: "expert_accepted",
              invitedExpertId: "expert-001",
              acceptedExpertId: "expert-001"
            }),
            timelineItem: {
              id: "tl-doctor-action-1",
              status: "expert_accepted",
              label: "专家已接受邀约",
              actorRole: "expert",
              actorName: "王明远",
              at: "2026-07-24T10:00:00+08:00"
            },
            duplicate: false
          };
        },
        async getCase(caseId) {
          return repository.cases.find((item) => item.id === caseId);
        },
        async listCases() {
          return repository.cases;
        }
      }
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/cases/case-action-receipt/accept",
      headers: { "x-idempotency-key": "action-key-001" }
    });

    expect(response.statusCode).toBe(200);
    expect((repository as never as { actionReceipts: unknown[] }).actionReceipts).toContainEqual(
      expect.objectContaining({
        idempotencyKey: "action-key-001",
        caseId: "case-action-receipt",
        actionType: "accept",
        status: "accepted"
      })
    );

    await app.close();
  });
});
