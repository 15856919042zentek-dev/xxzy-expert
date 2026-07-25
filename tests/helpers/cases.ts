import type { ConsultationCase } from "../../server/src/domain/contracts";

export function makeCase(overrides: Partial<ConsultationCase> = {}): ConsultationCase {
  return {
    id: "case-test",
    caseNo: "MC-QY-20260723-001",
    status: "expert_invited",
    priority: "normal",
    patient: {
      name: "李某",
      gender: "男",
      age: 68,
      phoneMasked: "138****1024",
      allergyHistory: "无明确药物过敏史",
      pastHistory: "高血压病史 10 年"
    },
    localDoctorId: "doctor-1",
    localOrgName: "漆园社区卫生服务中心",
    department: "全科医学科",
    chiefComplaint: "头晕乏力 3 天，血压波动。",
    consultationPurpose: "请专家协助评估慢病控制与后续处置建议。",
    invitedExpertId: "expert-001",
    attachments: [
      {
        id: "att-1",
        type: "consultation_consent",
        name: "会诊同意书.pdf",
        fileUrl: "https://example.local/files/consent.pdf",
        uploadedBy: "doctor-1",
        uploadedAt: "2026-07-23T08:00:00+08:00"
      }
    ],
    requiredAttachmentTypes: ["consultation_consent"],
    timeline: [
      {
        id: "tl-1",
        status: "expert_invited",
        label: "医生已发送专家邀约",
        actorRole: "doctor",
        actorName: "张医生",
        at: "2026-07-23T08:30:00+08:00"
      }
    ],
    ...overrides
  };
}
