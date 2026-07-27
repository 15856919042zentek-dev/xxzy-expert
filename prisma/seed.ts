import { PrismaClient } from "@prisma/client";
import { createRepository } from "../server/src/repositories/memory.js";

const prisma = new PrismaClient();
const seed = createRepository();

await prisma.expertSession.upsert({
  where: { id: seed.session.id },
  update: {
    expertId: seed.session.expert.id,
    role: seed.session.role,
    token: seed.session.token,
    expertJson: seed.session.expert
  },
  create: {
    id: seed.session.id,
    expertId: seed.session.expert.id,
    role: seed.session.role,
    token: seed.session.token,
    expertJson: seed.session.expert
  }
});

for (const invitation of seed.invitations) {
  await prisma.expertInvitation.upsert({
    where: { id: invitation.id },
    update: {
      inviteCode: invitation.inviteCode,
      expertName: invitation.expertName,
      mobileMasked: invitation.mobileMasked,
      source: invitation.source,
      status: invitation.status,
      expiresAt: new Date(invitation.expiresAt),
      payloadJson: invitation
    },
    create: {
      id: invitation.id,
      inviteCode: invitation.inviteCode,
      expertName: invitation.expertName,
      mobileMasked: invitation.mobileMasked,
      source: invitation.source,
      status: invitation.status,
      expiresAt: new Date(invitation.expiresAt),
      payloadJson: invitation
    }
  });
}

for (const caseItem of seed.cases) {
  await prisma.invitationQueueItem.upsert({
    where: { caseId: caseItem.id },
    update: {
      invitationId: `seed-${caseItem.id}`,
      expertId: caseItem.invitedExpertId ?? seed.session.expert.id,
      status: caseItem.status,
      priority: caseItem.priority,
      caseJson: caseItem
    },
    create: {
      id: `queue-seed-${caseItem.id}`,
      caseId: caseItem.id,
      invitationId: `seed-${caseItem.id}`,
      expertId: caseItem.invitedExpertId ?? seed.session.expert.id,
      status: caseItem.status,
      priority: caseItem.priority,
      caseJson: caseItem
    }
  });
}

await prisma.$disconnect();
