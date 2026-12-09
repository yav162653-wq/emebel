BEGIN;

CREATE TABLE "identity_recovery_requests" (
    "id" TEXT NOT NULL,
    "sourceUserId" INTEGER NOT NULL,
    "targetUserId" INTEGER NOT NULL,
    "identityId" INTEGER NOT NULL,
    "otpChallengeId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "identity_recovery_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "identity_recovery_requests_otpChallengeId_key"
    ON "identity_recovery_requests"("otpChallengeId");
CREATE INDEX "identity_recovery_requests_targetUserId_completedAt_idx"
    ON "identity_recovery_requests"("targetUserId", "completedAt");
CREATE INDEX "identity_recovery_requests_identityId_completedAt_idx"
    ON "identity_recovery_requests"("identityId", "completedAt");
CREATE INDEX "identity_recovery_requests_expiresAt_idx"
    ON "identity_recovery_requests"("expiresAt");

ALTER TABLE "identity_recovery_requests"
    ADD CONSTRAINT "identity_recovery_requests_sourceUserId_fkey"
    FOREIGN KEY ("sourceUserId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_recovery_requests"
    ADD CONSTRAINT "identity_recovery_requests_targetUserId_fkey"
    FOREIGN KEY ("targetUserId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_recovery_requests"
    ADD CONSTRAINT "identity_recovery_requests_identityId_fkey"
    FOREIGN KEY ("identityId") REFERENCES "identities"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "identity_recovery_requests"
    ADD CONSTRAINT "identity_recovery_requests_otpChallengeId_fkey"
    FOREIGN KEY ("otpChallengeId") REFERENCES "otp_challenges"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
