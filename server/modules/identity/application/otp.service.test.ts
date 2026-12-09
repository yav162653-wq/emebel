import assert from "node:assert/strict";
import test from "node:test";
import { DomainError } from "../../../../packages/kernel/src";
import type {
  OtpChallengeRecord,
  OtpChallengeRepository,
  OtpProvider,
} from "../domain/otp";
import { HmacOtpSecretHasher } from "../infrastructure/crypto-otp-hasher";
import { TelegramOtpProvider } from "../infrastructure/telegram-otp.provider";
import { OtpService } from "./otp.service";

class MemoryOtpRepository implements OtpChallengeRepository {
  challenge: OtpChallengeRecord | null = null;
  events: string[] = [];

  async createWithRateLimit(input: {
    channel: OtpChallengeRecord["channel"];
    purpose: OtpChallengeRecord["purpose"];
    destinationHash: string;
    requestIpHash: string;
    codeHash: string;
    maxAttempts: number;
    expiresAt: Date;
    now: Date;
  }) {
    if (this.challenge) return null;
    this.challenge = {
      id: "challenge-1",
      channel: input.channel,
      purpose: input.purpose,
      destinationHash: input.destinationHash,
      requestIpHash: input.requestIpHash,
      codeHash: input.codeHash,
      attempts: 0,
      maxAttempts: input.maxAttempts,
      expiresAt: input.expiresAt,
      usedAt: null,
    };
    this.events.push("OtpRequested");
    return { id: this.challenge.id };
  }

  async findById(id: string) {
    return this.challenge?.id === id ? structuredClone(this.challenge) : null;
  }

  async recordFailedAttempt(id: string, _now: Date, maxAttempts: number) {
    if (this.challenge?.id === id && this.challenge.attempts < maxAttempts) {
      this.challenge.attempts += 1;
    }
    this.events.push("OtpFailed");
    return 1;
  }

  async recordFailure() {
    this.events.push("OtpFailed");
  }

  async consume(id: string, now: Date, maxAttempts: number) {
    if (
      this.challenge?.id !== id
      || this.challenge.usedAt
      || this.challenge.expiresAt <= now
      || this.challenge.attempts >= maxAttempts
    ) {
      return false;
    }
    this.challenge.usedAt = now;
    this.events.push("OtpVerified");
    return true;
  }

  async invalidate(id: string, now: Date) {
    if (this.challenge?.id === id) this.challenge.usedAt = now;
  }

  async recordDelivery(
    _id: string,
    action: "OtpSent" | "OtpDelivered" | "OtpFailed",
  ) {
    this.events.push(action);
  }
}

class MemoryOtpProvider implements OtpProvider {
  readonly channel = "telegram_otp" as const;
  sentCodes: string[] = [];

  async send(input: { destination: string; code: string }) {
    this.sentCodes.push(input.code);
  }
}

function createService(
  repository = new MemoryOtpRepository(),
  recoveryMaxAttempts = 3,
) {
  const provider = new MemoryOtpProvider();
  const service = new OtpService({
    repository,
    providers: [provider],
    hasher: new HmacOtpSecretHasher("test-secret"),
    config: {
      ttlSeconds: 300,
      maxAttempts: 2,
      linkMaxAttempts: 3,
      recoveryMaxAttempts,
      limits: {
        destinationMaxRequests: 3,
        destinationWindowMs: 900_000,
        ipMaxRequests: 10,
        ipWindowMs: 3_600_000,
      },
    },
    clock: { now: () => new Date("2026-01-01T00:00:00.000Z") },
    generateCode: () => "123456",
  });
  return { provider, repository, service };
}

test("OTP request persists only a hash and verification is one-time", async () => {
  const { provider, repository, service } = createService();
  const result = await service.request({
    channel: "telegram_otp",
    destination: "@member",
    purpose: "sign_in",
  }, "192.0.2.10");

  assert.equal(result.challengeId, "challenge-1");
  assert.equal("code" in result, false);
  assert.deepEqual(provider.sentCodes, ["123456"]);
  assert.notEqual(repository.challenge?.codeHash, "123456");

  const verified = await service.verify({
    challengeId: result.challengeId,
    code: "123456",
    destination: "@member",
  }, "192.0.2.10");
  assert.deepEqual(verified, {
    channel: "telegram_otp",
    destination: "@member",
    purpose: "sign_in",
  });
  await assert.rejects(
    service.verify({
      challengeId: result.challengeId,
      code: "123456",
      destination: "@member",
    }, "192.0.2.10"),
    (error: unknown) => error instanceof DomainError && error.code === "OTP_INVALID",
  );
  assert.deepEqual(repository.events, [
    "OtpRequested",
    "OtpSent",
    "OtpDelivered",
    "OtpVerified",
    "OtpFailed",
  ]);
});

test("OTP failed attempts are counted and capped", async () => {
  const { repository, service } = createService();
  const { challengeId } = await service.request({
    channel: "telegram_otp",
    destination: "@member",
    purpose: "verify",
  }, null);

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await assert.rejects(
      service.verify({ challengeId, code: "000000", destination: "@member" }, null),
      (error: unknown) => error instanceof DomainError && error.code === "OTP_INVALID",
    );
  }
  await assert.rejects(
    service.verify({ challengeId, code: "123456", destination: "@member" }, null),
    (error: unknown) => error instanceof DomainError && error.code === "OTP_INVALID",
  );
  assert.equal(repository.challenge?.attempts, 2);
});

test("identity link challenges use the configured link attempt limit", async () => {
  const { repository, service } = createService();
  await service.request({
    channel: "telegram_otp",
    destination: "@member",
    purpose: "link",
  }, null);

  assert.equal(repository.challenge?.maxAttempts, 3);
});

test("recovery OTPs use the configured attempt limit and atomic verification does not consume early", async () => {
  const { repository, service } = createService(new MemoryOtpRepository(), 1);
  const { challengeId } = await service.request({
    channel: "telegram_otp",
    destination: "@member",
    purpose: "identity_recovery",
  }, null);
  assert.equal(repository.challenge?.maxAttempts, 1);

  const verification = await service.prepareAtomicVerification({
    challengeId,
    code: "123456",
    destination: "@member",
  }, null);
  assert.equal(verification.purpose, "identity_recovery");
  assert.equal(verification.maxAttempts, 1);
  assert.notEqual(verification.codeHash, "123456");
  assert.equal(repository.challenge?.usedAt, null);
});

test("an unregistered OTP channel is reported as not implemented", async () => {
  const repository = new MemoryOtpRepository();
  const service = new OtpService({
    repository,
    providers: [],
    hasher: new HmacOtpSecretHasher("test-secret"),
    config: {
      ttlSeconds: 300,
      maxAttempts: 5,
      limits: {
        destinationMaxRequests: 3,
        destinationWindowMs: 900_000,
        ipMaxRequests: 10,
        ipWindowMs: 3_600_000,
      },
    },
    generateCode: () => "123456",
  });

  await assert.rejects(
    service.request({
      channel: "telegram_otp",
      destination: "@member",
      purpose: "link",
    }, null),
    (error: unknown) =>
      error instanceof DomainError && error.code === "OTP_PROVIDER_NOT_IMPLEMENTED",
  );
});

test("OTP verification binds the destination and leaves a valid challenge usable after profile validation fails", async () => {
  const { repository, service } = createService();
  const { challengeId } = await service.request({
    channel: "telegram_otp",
    destination: "@member",
    purpose: "sign_in",
  }, null);

  await assert.rejects(
    service.verify(
      { challengeId, code: "123456", destination: "@other" },
      null,
    ),
    (error: unknown) => error instanceof DomainError && error.code === "OTP_INVALID",
  );
  await assert.rejects(
    service.verify(
      { challengeId, code: "123456", destination: "@member" },
      null,
      async () => {
        throw new DomainError("OTP_NAME_REQUIRED", "Name required");
      },
    ),
    (error: unknown) => error instanceof DomainError && error.code === "OTP_NAME_REQUIRED",
  );
  assert.equal(repository.challenge?.usedAt, null);
});

test("OTP requests surface rate-limit rejection", async () => {
  const { service } = createService();
  await service.request({
    channel: "telegram_otp",
    destination: "@member",
    purpose: "sign_in",
  }, null);
  await assert.rejects(
    service.request({
      channel: "telegram_otp",
      destination: "@member",
      purpose: "sign_in",
    }, null),
    (error: unknown) => error instanceof DomainError && error.code === "OTP_RATE_LIMITED",
  );
});

test("Telegram delivery failure invalidates the persisted challenge", async () => {
  const repository = new MemoryOtpRepository();
  const service = new OtpService({
    repository,
    providers: [
      new TelegramOtpProvider({
        botToken: "test-token",
        messageTemplate: "Code: {code}",
        maxAttempts: 1,
        retryBaseMs: 1,
        timeoutMs: 100,
        ttlMinutes: 5,
        fetchImpl: async () => new Response(
          JSON.stringify({ ok: false, description: "Bad Request", error_code: 400 }),
          { status: 400 },
        ),
      }),
    ],
    hasher: new HmacOtpSecretHasher("test-secret"),
    config: {
      ttlSeconds: 300,
      maxAttempts: 5,
      limits: {
        destinationMaxRequests: 3,
        destinationWindowMs: 900_000,
        ipMaxRequests: 10,
        ipWindowMs: 3_600_000,
      },
    },
    generateCode: () => "123456",
  });

  await assert.rejects(
    service.request({
      channel: "telegram_otp",
      destination: "@member",
      purpose: "sign_in",
    }, null),
    (error: unknown) =>
      error instanceof DomainError && error.code === "OTP_PROVIDER_UNAVAILABLE",
  );
  assert.ok(repository.challenge?.usedAt);
});
