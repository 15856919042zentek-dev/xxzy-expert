import { describe, expect, it } from "vitest";
import { buildServer } from "../server/src/app";
import type { DoctorClient } from "../server/src/integrations/doctor-client";

describe("expert backend API", () => {
  it("returns the expert session and doctor-pushed invite queue", async () => {
    const app = buildServer();
    const me = await app.inject({ method: "GET", url: "/api/auth/me" });
    const cases = await app.inject({ method: "GET", url: "/api/cases?status=expert_invited" });

    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({
      role: "expert",
      expert: { status: "active", serviceStatus: "available" }
    });

    expect(cases.statusCode).toBe(200);
    expect(cases.json()).toMatchObject({
      items: [
        {
          status: "expert_invited",
          patient: { gender: "男" },
          requiredAttachmentTypes: ["consultation_consent"]
        }
      ]
    });

    await app.close();
  });

  it("supports expert pre-review and appointment confirmation without meeting fields", async () => {
    const app = buildServer(undefined, { doctorClient: localSuccessDoctorClient });

    const accept = await app.inject({ method: "POST", url: "/api/cases/case-1001/accept" });
    expect(accept.statusCode).toBe(200);
    expect(accept.json()).toMatchObject({ status: "expert_accepted" });

    const appointment = await app.inject({
      method: "POST",
      url: "/api/cases/case-1001/appointment",
      payload: {
        scheduledAt: "2026-07-24T09:30:00+08:00",
        preparationNote: "请医生准备血压和用药记录"
      }
    });

    expect(appointment.statusCode).toBe(200);
    expect(appointment.json()).toMatchObject({
      status: "scheduled",
      appointment: {
        scheduledAt: "2026-07-24T09:30:00+08:00",
        preparationNote: "请医生准备血压和用药记录"
      }
    });
    expect(JSON.stringify(appointment.json())).not.toMatch(/meeting|video|TRTC|会议链接|会议号/i);

    await app.close();
  });
});

const localSuccessDoctorClient: DoctorClient = {
  async sendExpertAction() {
    return { ok: true, status: 200 };
  },
  async getCase() {
    return undefined;
  },
  async listCases() {
    return [];
  }
};
