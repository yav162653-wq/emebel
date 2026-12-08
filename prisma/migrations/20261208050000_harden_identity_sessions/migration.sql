ALTER TABLE "identity_sessions"
    ADD COLUMN "refreshTokenHash" TEXT,
    ADD COLUMN "rotatedAt" TIMESTAMP(3),
    ADD COLUMN "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "identity_sessions_refreshTokenHash_key"
    ON "identity_sessions"("refreshTokenHash");
