import type {
  ConsultationCase,
  ExpertInvitation,
  ExpertInvitationReceipt,
  ExpertProfile,
  ExpertSession
} from "../domain/contracts.js";

export interface ExpertRepository {
  session: ExpertSession;
  invitations: ExpertInvitation[];
  cases: ConsultationCase[];
  invitationReceipts: Array<ExpertInvitationReceipt & { idempotencyKey: string; invitationId: string }>;
}

interface CreateRepositoryOptions {
  seedCases?: ConsultationCase[];
}

export function createRepository(options: CreateRepositoryOptions = {}): ExpertRepository {
  const expert: ExpertProfile = {
    id: "expert-001",
    name: "王明远",
    mobileMasked: "139****5678",
    hospital: "安徽省中医院",
    department: "内分泌科",
    title: "主任医师",
    specialties: ["糖尿病", "高血压", "慢病综合管理"],
    hometownTag: "漆园乡贤",
    licenseNoMasked: "****3456",
    status: "active",
    availableSlots: ["周二 09:00-11:00", "周四 14:00-16:00"],
    serviceStatus: "available"
  };

  return {
    session: {
      id: "session-expert-001",
      role: "expert",
      token: "dev-expert-session-token",
      expert
    },
    invitations: [
      {
        id: "inv-1001",
        inviteCode: "QYXY-2026",
        expertName: "王明远",
        mobileMasked: "139****5678",
        source: "漆园英贤专家入驻",
        status: "sent",
        expiresAt: "2026-08-31T23:59:59+08:00"
      }
    ],
    invitationReceipts: [],
    cases: options.seedCases ?? [
      {
        id: "case-1001",
        caseNo: "MC-QY-20260723-001",
        status: "expert_invited",
        priority: "urgent",
        patient: {
          name: "李某",
          gender: "男",
          age: 68,
          phoneMasked: "138****1024",
          idNoMasked: "3416**********1024",
          allergyHistory: "无明确药物过敏史",
          pastHistory: "高血压病史 10 年，糖尿病病史 6 年"
        },
        localDoctorId: "doctor-1",
        localOrgName: "漆园社区卫生服务中心",
        department: "全科医学科",
        chiefComplaint: "头晕乏力 3 天，血压波动，空腹血糖偏高。",
        consultationPurpose: "请专家协助评估慢病控制情况，并给出会诊后处置建议。",
        invitedExpertId: "expert-001",
        attachments: [
          {
            id: "att-1001",
            type: "consultation_consent",
            name: "会诊同意书.pdf",
            fileUrl: "https://expert-api.local/files/case-1001/consent",
            description: "患者与医院已签署的会诊同意书",
            uploadedBy: "doctor-1",
            uploadedAt: "2026-07-23T08:00:00+08:00"
          },
          {
            id: "att-1002",
            type: "lab_report",
            name: "近期化验单.pdf",
            fileUrl: "https://expert-api.local/files/case-1001/lab",
            uploadedBy: "doctor-1",
            uploadedAt: "2026-07-23T08:10:00+08:00"
          }
        ],
        requiredAttachmentTypes: ["consultation_consent"],
        timeline: [
          {
            id: "tl-1001-1",
            status: "submitted",
            label: "医生已提交会诊申请",
            actorRole: "doctor",
            actorName: "张医生",
            at: "2026-07-23T08:20:00+08:00"
          },
          {
            id: "tl-1001-2",
            status: "expert_invited",
            label: "医生已发送专家邀约",
            actorRole: "doctor",
            actorName: "张医生",
            at: "2026-07-23T08:30:00+08:00"
          }
        ]
      },
      {
        id: "case-1002",
        caseNo: "MC-QY-20260723-002",
        status: "pending_expert_opinion",
        priority: "normal",
        patient: {
          name: "周某",
          gender: "女",
          age: 57,
          phoneMasked: "139****7721",
          pastHistory: "冠心病术后随访"
        },
        localDoctorId: "doctor-2",
        localOrgName: "漆园镇卫生院",
        department: "心血管内科",
        chiefComplaint: "胸闷间断发作一周。",
        consultationPurpose: "请专家给出会诊后用药和随访建议。",
        invitedExpertId: "expert-001",
        acceptedExpertId: "expert-001",
        attachments: [
          {
            id: "att-2001",
            type: "consultation_consent",
            name: "会诊同意书.pdf",
            fileUrl: "https://expert-api.local/files/case-1002/consent",
            uploadedBy: "doctor-2",
            uploadedAt: "2026-07-23T09:20:00+08:00"
          },
          {
            id: "att-2002",
            type: "ecg",
            name: "心电图.jpg",
            fileUrl: "https://expert-api.local/files/case-1002/ecg",
            uploadedBy: "doctor-2",
            uploadedAt: "2026-07-23T09:22:00+08:00"
          }
        ],
        requiredAttachmentTypes: ["consultation_consent"],
        appointment: {
          id: "appt-case-1002",
          scheduledAt: "2026-07-24T15:00:00+08:00",
          confirmedByDoctorId: "doctor-2",
          confirmedByExpertId: "expert-001",
          preparationNote: "请医生准备近期心电图和用药清单"
        },
        timeline: [
          {
            id: "tl-2001-1",
            status: "scheduled",
            label: "会诊预约时间已确认",
            actorRole: "expert",
            actorName: "王明远",
            at: "2026-07-23T10:00:00+08:00"
          },
          {
            id: "tl-2001-2",
            status: "pending_expert_opinion",
            label: "等待专家提交会诊建议",
            actorRole: "expert",
            actorName: "王明远",
            at: "2026-07-23T10:05:00+08:00"
          }
        ]
      }
    ]
  };
}
