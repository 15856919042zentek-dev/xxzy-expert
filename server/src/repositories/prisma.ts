import { PrismaClient } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import type { ConsultationCase, ExpertInvitation, ExpertInvitationReceipt } from "../domain/contracts.js";
import type { WorkbenchSummary } from "../domain/workflow.js";
import { createRepository, type ExpertActionReceiptRecord, type ExpertRepository, type OnboardingDraftRecord } from "./memory.js";

export async function createPrismaRepository(prisma = new PrismaClient()): Promise<ExpertRepository> {
  await seedIfEmpty(prisma);

  const seed = createRepository({ seedCases: [] });
  const session = await prisma.expertSession.findUnique({ where: { id: seed.session.id } });
  const invitations = await prisma.expertInvitation.findMany({ orderBy: { createdAt: "asc" } });
  const cases = await prisma.invitationQueueItem.findMany({ orderBy: { createdAt: "asc" } });
  const invitationReceipts = await prisma.invitationReceipt.findMany({ orderBy: { createdAt: "asc" } });
  const onboardingDrafts = await prisma.onboardingDraft.findMany({ orderBy: { updatedAt: "asc" } });
  const actionReceipts = await prisma.expertActionReceipt.findMany({ orderBy: { createdAt: "asc" } });
  const workbenchState = await prisma.workbenchState.findUnique({ where: { expertId: seed.session.expert.id } });

  const repository = createRepository({ seedCases: cases.map((item) => item.caseJson as unknown as ConsultationCase) });
  if (session) {
    repository.session = {
      id: session.id,
      role: "expert",
      token: session.token,
      expert: session.expertJson as unknown as ExpertRepository["session"]["expert"]
    };
  }
  repository.invitations = invitations.map((item) => {
    const payload = item.payloadJson as Partial<ExpertInvitation> | null;
    return {
      id: item.id,
      inviteCode: item.inviteCode,
      expertId: payload?.expertId ?? repository.session.expert.id,
      expertName: item.expertName,
      mobileMasked: item.mobileMasked,
      source: item.source,
      status: item.status as ExpertInvitation["status"],
      expiresAt: item.expiresAt.toISOString()
    };
  });
  repository.invitationReceipts = invitationReceipts.map((item) => ({
    queueItemId: item.queueItemId,
    caseId: item.caseId,
    status: item.status as ExpertInvitationReceipt["status"],
    idempotencyKey: item.idempotencyKey,
    invitationId: item.invitationId
  }));
  repository.onboardingDrafts = onboardingDrafts.map((item) => ({
    expertId: item.expertId,
    profile: item.profileJson as unknown as OnboardingDraftRecord["profile"],
    status: item.status as OnboardingDraftRecord["status"],
    updatedAt: item.updatedAt.toISOString()
  }));
  repository.actionReceipts = actionReceipts.map((item) => ({
    actionId: item.actionId,
    idempotencyKey: item.idempotencyKey ?? undefined,
    caseId: item.caseId,
    actionType: item.actionType as ExpertActionReceiptRecord["actionType"],
    expertId: item.expertId,
    status: item.status as ExpertActionReceiptRecord["status"],
    doctorResult: item.doctorResponseJson,
    createdAt: item.createdAt.toISOString()
  }));
  if (workbenchState) {
    repository.workbenchState = {
      expertId: workbenchState.expertId,
      summary: workbenchState.summaryJson as unknown as WorkbenchSummary,
      updatedAt: workbenchState.updatedAt.toISOString()
    };
  }

  repository.saveSession = async () => {
    await prisma.expertSession.upsert({
      where: { id: repository.session.id },
      update: {
        expertId: repository.session.expert.id,
        role: repository.session.role,
        token: repository.session.token,
        expertJson: toJson(repository.session.expert)
      },
      create: {
        id: repository.session.id,
        expertId: repository.session.expert.id,
        role: repository.session.role,
        token: repository.session.token,
        expertJson: toJson(repository.session.expert)
      }
    });
  };

  repository.upsertInvitation = async (invitation) => {
    upsertLocalInvitation(repository, invitation);
    await prisma.expertInvitation.upsert({
      where: { id: invitation.id },
      update: {
        inviteCode: invitation.inviteCode,
        expertName: invitation.expertName,
        mobileMasked: invitation.mobileMasked,
        source: invitation.source,
        status: invitation.status,
        expiresAt: new Date(invitation.expiresAt),
        payloadJson: toJson(invitation)
      },
      create: {
        id: invitation.id,
        inviteCode: invitation.inviteCode,
        expertName: invitation.expertName,
        mobileMasked: invitation.mobileMasked,
        source: invitation.source,
        status: invitation.status,
        expiresAt: new Date(invitation.expiresAt),
        payloadJson: toJson(invitation)
      }
    });
  };

  repository.upsertOnboardingDraft = async (draft) => {
    const record: OnboardingDraftRecord = {
      ...draft,
      updatedAt: new Date().toISOString()
    };
    upsertLocalOnboardingDraft(repository, record);
    await prisma.onboardingDraft.upsert({
      where: { expertId: draft.expertId },
      update: {
        profileJson: toJson(draft.profile),
        status: draft.status
      },
      create: {
        expertId: draft.expertId,
        profileJson: toJson(draft.profile),
        status: draft.status
      }
    });
  };

  repository.upsertCase = async (caseItem, meta = {}) => {
    upsertLocalCase(repository, caseItem);
    const existing = await prisma.invitationQueueItem.findUnique({ where: { caseId: caseItem.id } });
    await prisma.invitationQueueItem.upsert({
      where: { caseId: caseItem.id },
      update: {
        invitationId: meta.invitationId ?? existing?.invitationId ?? caseItem.id,
        expertId: caseItem.invitedExpertId ?? repository.session.expert.id,
        status: caseItem.status,
        priority: caseItem.priority,
        caseJson: toJson(caseItem)
      },
      create: {
        id: meta.queueItemId ?? `queue-${caseItem.id}`,
        caseId: caseItem.id,
        invitationId: meta.invitationId ?? caseItem.id,
        expertId: caseItem.invitedExpertId ?? repository.session.expert.id,
        status: caseItem.status,
        priority: caseItem.priority,
        caseJson: toJson(caseItem)
      }
    });
  };

  repository.recordInvitationReceipt = async (receipt) => {
    upsertLocalInvitationReceipt(repository, receipt);
    await prisma.invitationReceipt.upsert({
      where: {
        idempotencyKey_invitationId: {
          idempotencyKey: receipt.idempotencyKey,
          invitationId: receipt.invitationId
        }
      },
      update: {
        queueItemId: receipt.queueItemId,
        caseId: receipt.caseId,
        status: receipt.status
      },
      create: {
        idempotencyKey: receipt.idempotencyKey,
        invitationId: receipt.invitationId,
        queueItemId: receipt.queueItemId,
        caseId: receipt.caseId,
        status: receipt.status
      }
    });
  };

  repository.recordActionReceipt = async (receipt) => {
    const record: ExpertActionReceiptRecord = {
      ...receipt,
      createdAt: new Date().toISOString()
    };
    upsertLocalActionReceipt(repository, record);
    await prisma.expertActionReceipt.upsert({
      where: { actionId: receipt.actionId },
      update: {
        idempotencyKey: receipt.idempotencyKey ?? null,
        caseId: receipt.caseId,
        actionType: receipt.actionType,
        expertId: receipt.expertId,
        status: receipt.status,
        doctorResponseJson: toJson(receipt.doctorResult)
      },
      create: {
        actionId: receipt.actionId,
        idempotencyKey: receipt.idempotencyKey ?? null,
        caseId: receipt.caseId,
        actionType: receipt.actionType,
        expertId: receipt.expertId,
        status: receipt.status,
        doctorResponseJson: toJson(receipt.doctorResult)
      }
    });
  };

  repository.saveWorkbenchState = async (summary) => {
    repository.workbenchState = {
      expertId: repository.session.expert.id,
      summary,
      updatedAt: new Date().toISOString()
    };
    await prisma.workbenchState.upsert({
      where: { expertId: repository.session.expert.id },
      update: { summaryJson: toJson(summary) },
      create: {
        expertId: repository.session.expert.id,
        summaryJson: toJson(summary)
      }
    });
  };

  return repository;
}

async function seedIfEmpty(prisma: PrismaClient) {
  const existing = await prisma.expertSession.findFirst();
  if (existing) {
    return;
  }

  const seed = createRepository();
  await prisma.expertSession.create({
    data: {
      id: seed.session.id,
      expertId: seed.session.expert.id,
      role: seed.session.role,
      token: seed.session.token,
      expertJson: toJson(seed.session.expert)
    }
  });
  await prisma.expertInvitation.createMany({
    data: seed.invitations.map((invitation) => ({
      id: invitation.id,
      inviteCode: invitation.inviteCode,
      expertName: invitation.expertName,
      mobileMasked: invitation.mobileMasked,
      source: invitation.source,
      status: invitation.status,
      expiresAt: new Date(invitation.expiresAt),
      payloadJson: toJson(invitation)
    })),
    skipDuplicates: true
  });
  for (const caseItem of seed.cases) {
    await prisma.invitationQueueItem.create({
      data: {
        id: `queue-seed-${caseItem.id}`,
        caseId: caseItem.id,
        invitationId: `seed-${caseItem.id}`,
        expertId: caseItem.invitedExpertId ?? seed.session.expert.id,
        status: caseItem.status,
        priority: caseItem.priority,
        caseJson: toJson(caseItem)
      }
    });
  }
}

function toJson(value: unknown): Prisma.InputJsonValue {
  const serialized = JSON.stringify(value);
  return serialized === undefined
    ? ({} as Prisma.InputJsonValue)
    : (JSON.parse(serialized) as Prisma.InputJsonValue);
}

function upsertLocalInvitation(repository: ExpertRepository, invitation: ExpertInvitation) {
  const index = repository.invitations.findIndex((item) => item.id === invitation.id || item.inviteCode === invitation.inviteCode);
  if (index === -1) {
    repository.invitations.push(invitation);
  } else {
    repository.invitations[index] = invitation;
  }
}

function upsertLocalOnboardingDraft(repository: ExpertRepository, record: OnboardingDraftRecord) {
  const index = repository.onboardingDrafts.findIndex((item) => item.expertId === record.expertId);
  if (index === -1) {
    repository.onboardingDrafts.push(record);
  } else {
    repository.onboardingDrafts[index] = record;
  }
}

function upsertLocalCase(repository: ExpertRepository, caseItem: ConsultationCase) {
  const index = repository.cases.findIndex((item) => item.id === caseItem.id);
  if (index === -1) {
    repository.cases.push(caseItem);
  } else {
    repository.cases[index] = caseItem;
  }
}

function upsertLocalInvitationReceipt(
  repository: ExpertRepository,
  receipt: ExpertInvitationReceipt & { idempotencyKey: string; invitationId: string }
) {
  const index = repository.invitationReceipts.findIndex(
    (item) => item.idempotencyKey === receipt.idempotencyKey && item.invitationId === receipt.invitationId
  );
  if (index === -1) {
    repository.invitationReceipts.push(receipt);
  } else {
    repository.invitationReceipts[index] = receipt;
  }
}

function upsertLocalActionReceipt(repository: ExpertRepository, record: ExpertActionReceiptRecord) {
  const index = repository.actionReceipts.findIndex((item) => item.actionId === record.actionId);
  if (index === -1) {
    repository.actionReceipts.push(record);
  } else {
    repository.actionReceipts[index] = record;
  }
}
