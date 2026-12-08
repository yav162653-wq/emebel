CREATE TABLE "account_link_requests" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "provider" "OtpChannel" NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "otpChallengeId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "account_link_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "account_link_requests_otpChallengeId_key"
    ON "account_link_requests"("otpChallengeId");
CREATE UNIQUE INDEX "account_link_requests_tokenHash_key"
    ON "account_link_requests"("tokenHash");
CREATE INDEX "account_link_requests_userId_confirmedAt_idx"
    ON "account_link_requests"("userId", "confirmedAt");
CREATE INDEX "account_link_requests_expiresAt_idx"
    ON "account_link_requests"("expiresAt");

ALTER TABLE "account_link_requests"
    ADD CONSTRAINT "account_link_requests_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "account_link_requests"
    ADD CONSTRAINT "account_link_requests_otpChallengeId_fkey"
    FOREIGN KEY ("otpChallengeId") REFERENCES "otp_challenges"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
