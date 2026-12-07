BEGIN;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM "identities"
        WHERE "provider" NOT IN (
            'local', 'email', 'google', 'telegram', 'apple', 'github',
            'telegram_otp', 'sms_otp'
        )
    ) THEN
        RAISE EXCEPTION 'Identity migration found an unsupported provider value';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "identities"
        WHERE "provider" = 'local'
          AND COALESCE("credentials"->>'hash', '') = ''
    ) THEN
        RAISE EXCEPTION 'Identity migration found a local identity without a password hash';
    END IF;
END $$;

CREATE TYPE "IdentityProvider" AS ENUM (
    'local',
    'email',
    'google',
    'telegram',
    'apple',
    'github',
    'telegram_otp',
    'sms_otp'
);

CREATE TYPE "OtpChannel" AS ENUM ('telegram_otp', 'sms_otp');

ALTER TABLE "identities"
    RENAME COLUMN "providerId" TO "providerUserId";

ALTER TABLE "identities"
    ALTER COLUMN "provider" TYPE "IdentityProvider"
    USING ("provider"::"IdentityProvider"),
    ADD COLUMN "verifiedAt" TIMESTAMP(3),
    ADD COLUMN "metadata" JSONB,
    ADD COLUMN "attributes" JSONB;

DROP INDEX "identities_provider_providerId_key";
CREATE UNIQUE INDEX "identities_provider_providerUserId_key"
    ON "identities"("provider", "providerUserId");

UPDATE "identities"
SET "verifiedAt" = "createdAt"
WHERE "provider" IN ('email', 'google', 'github', 'telegram');

CREATE TABLE "credentials" (
    "id" SERIAL NOT NULL,
    "identityId" INTEGER NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "credentials_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "credentials_identityId_fkey"
        FOREIGN KEY ("identityId") REFERENCES "identities"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "credentials_identityId_key" ON "credentials"("identityId");

INSERT INTO "credentials" ("identityId", "passwordHash", "createdAt", "updatedAt")
SELECT "id", "credentials"->>'hash', "createdAt", "updatedAt"
FROM "identities"
WHERE "provider" = 'local';

UPDATE "identities"
SET "credentials" = '{}'::jsonb
WHERE "provider" = 'local';

CREATE TABLE "identity_sessions" (
    "id" TEXT NOT NULL,
    "expressSessionId" TEXT NOT NULL,
    "identityId" INTEGER NOT NULL,
    "deviceId" TEXT NOT NULL,
    "ip" VARCHAR(45),
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "identity_sessions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "identity_sessions_identityId_fkey"
        FOREIGN KEY ("identityId") REFERENCES "identities"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "identity_sessions_expressSessionId_key"
    ON "identity_sessions"("expressSessionId");
CREATE INDEX "identity_sessions_identityId_revokedAt_idx"
    ON "identity_sessions"("identityId", "revokedAt");
CREATE INDEX "identity_sessions_expiresAt_idx"
    ON "identity_sessions"("expiresAt");

CREATE TABLE "otp_challenges" (
    "id" TEXT NOT NULL,
    "identityId" INTEGER,
    "channel" "OtpChannel" NOT NULL,
    "purpose" TEXT NOT NULL,
    "destinationHash" TEXT NOT NULL,
    "requestIpHash" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "otp_challenges_identityId_fkey"
        FOREIGN KEY ("identityId") REFERENCES "identities"("id")
        ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "otp_challenges_attempts_nonnegative" CHECK ("attempts" >= 0),
    CONSTRAINT "otp_challenges_maxAttempts_positive" CHECK ("maxAttempts" > 0)
);

CREATE INDEX "otp_challenges_destinationHash_createdAt_idx"
    ON "otp_challenges"("destinationHash", "createdAt");
CREATE INDEX "otp_challenges_requestIpHash_createdAt_idx"
    ON "otp_challenges"("requestIpHash", "createdAt");
CREATE INDEX "otp_challenges_identityId_purpose_usedAt_idx"
    ON "otp_challenges"("identityId", "purpose", "usedAt");
CREATE INDEX "otp_challenges_expiresAt_idx" ON "otp_challenges"("expiresAt");

CREATE TABLE "identity_audit_logs" (
    "id" SERIAL NOT NULL,
    "actorId" INTEGER,
    "targetIdentityId" INTEGER,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "ip" VARCHAR(45),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "identity_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "identity_audit_logs_actorId_createdAt_idx"
    ON "identity_audit_logs"("actorId", "createdAt");
CREATE INDEX "identity_audit_logs_targetIdentityId_createdAt_idx"
    ON "identity_audit_logs"("targetIdentityId", "createdAt");
CREATE INDEX "identity_audit_logs_action_createdAt_idx"
    ON "identity_audit_logs"("action", "createdAt");

-- Existing express sessions do not record the authenticating identity. Force
-- one re-authentication rather than binding them to an arbitrary linked identity.
DELETE FROM "session";

COMMIT;
