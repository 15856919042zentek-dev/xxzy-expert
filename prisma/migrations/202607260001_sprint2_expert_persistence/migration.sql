CREATE TABLE "ExpertSession" (
    "id" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expertJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpertSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ExpertInvitation" (
    "id" TEXT NOT NULL,
    "inviteCode" TEXT NOT NULL,
    "expertName" TEXT NOT NULL,
    "mobileMasked" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "payloadJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpertInvitation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OnboardingDraft" (
    "id" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "profileJson" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingDraft_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InvitationQueueItem" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "caseJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvitationQueueItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InvitationReceipt" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "queueItemId" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvitationReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ExpertActionReceipt" (
    "id" TEXT NOT NULL,
    "actionId" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "caseId" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "doctorResponseJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpertActionReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WorkbenchState" (
    "expertId" TEXT NOT NULL,
    "summaryJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkbenchState_pkey" PRIMARY KEY ("expertId")
);

CREATE UNIQUE INDEX "ExpertSession_expertId_key" ON "ExpertSession"("expertId");
CREATE UNIQUE INDEX "ExpertInvitation_inviteCode_key" ON "ExpertInvitation"("inviteCode");
CREATE UNIQUE INDEX "OnboardingDraft_expertId_key" ON "OnboardingDraft"("expertId");
CREATE UNIQUE INDEX "InvitationQueueItem_caseId_key" ON "InvitationQueueItem"("caseId");
CREATE UNIQUE INDEX "InvitationReceipt_idempotencyKey_invitationId_key" ON "InvitationReceipt"("idempotencyKey", "invitationId");
CREATE UNIQUE INDEX "ExpertActionReceipt_actionId_key" ON "ExpertActionReceipt"("actionId");
