CREATE TABLE "AppointmentCandidate" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "holdExpiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppointmentCandidate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AppointmentCandidateOffer" (
    "id" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "candidateIds" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppointmentCandidateOffer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AppointmentCandidateOperation" (
    "id" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "doctorId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppointmentCandidateOperation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AppointmentCandidate_caseId_idx" ON "AppointmentCandidate"("caseId");
CREATE INDEX "AppointmentCandidate_expertId_status_startsAt_idx" ON "AppointmentCandidate"("expertId", "status", "startsAt");
CREATE UNIQUE INDEX "AppointmentCandidateOffer_caseId_expertId_idempotencyKey_key" ON "AppointmentCandidateOffer"("caseId", "expertId", "idempotencyKey");
CREATE UNIQUE INDEX "AppointmentCandidateOperation_candidateId_operation_idempotencyKey_key" ON "AppointmentCandidateOperation"("candidateId", "operation", "idempotencyKey");

CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "AppointmentCandidate"
ADD CONSTRAINT "AppointmentCandidate_active_slot_excl"
EXCLUDE USING gist (
  "expertId" WITH =,
  tsrange("startsAt", "endsAt", '[)') WITH &&
)
WHERE ("status" IN ('held', 'booked'));
