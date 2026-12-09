import assert from "node:assert/strict";
import test from "node:test";
import { DomainError } from "../../../../packages/kernel/src";
import type {
  IdentityRecoveryRepository,
  PendingIdentityRecovery,
  RecoverableIdentity,
} from "../domain/identity-recovery.repository";
import type { AtomicOtpVerification, OtpChannel, OtpRequest } from "../domain/otp";
import { IdentityRecoveryService } from "./identity-recovery.service";

const targetUserId = 20;
const sourceUserId = 7;
const challengeId = "recovery-challenge";
const now = new Date("2026-12-09T03:30:00.000Z");
const expiresAt = new Date(now.getTime() + 300_000);

class MemoryRecoveryRepository implements IdentityRecoveryRepository {
  recoverable: RecoverableIdentity | null = {
    id: 44,
    sourceUserId,
    providerId: "542379572",
  };
  pending: PendingIdentityRecovery | null = null;
  failures: Array<{ stage: string; errorCode: string }> = [];
  completed = false;

  async findRecoverableIdentity(
    requestedTargetId: number,
    _channel: OtpChannel,
    providerId: string,
  ) {
    if (
      requestedTargetId !== targetUserId
      || this.recoverable?.providerId !== providerId
      || this.recoverable.sourceUserId === requestedTargetId
    ) {
      return null;
    }
    return this.recoverable;
  }

  async createRequest(input: {
    sourceUserId: number;
    targetUserId: number;
    identityId: number;
    channel: OtpChannel;
    providerId: string;
    challengeId: string;
    expiresAt: Date;
    now: Date;
  }) {
    this.pending = {
      id: "request-1",
      sourceUserId: input.sourceUserId,
      targetUserId: input.targetUserId,
      identityId: input.identityId,
      channel: input.channel,
      providerId: input.providerId,
      challengeId: input.challengeId,
      expiresAt: input.expiresAt,
    };
  }

  async findPendingRequest(
    requestedTargetId: number,
    requestedChallengeId: string,
    requestedNow: Date,
  ) {
    if (
      !this.pending
      || this.completed
      || this.pending.targetUserId !== requestedTargetId
      || this.pending.challengeId !== requestedChallengeId
      || this.pending.expiresAt <= requestedNow
    ) {
      return null;
    }
    return this.pending;
  }

  async completeRequest(input: {
    targetUserId: number;
    challengeId: string;
    now: Date;
    verification: AtomicOtpVerification;
  }) {
    if (
      this.completed
      || !this.pending
      || this.pending.targetUserId !== input.targetUserId
      || this.pending.challengeId !== input.challengeId
      || input.verification.purpose !== "identity_recovery"
    ) {
      return false;
    }
    this.completed = true;
    return true;
  }

  async recordFailure(input: { stage: "request" | "verify"; errorCode: string }) {
    this.failures.push(input);
  }
}

function createService(repository = new MemoryRecoveryRepository()) {
  const otpRequests: OtpRequest[] = [];
  let currentTime = now;
  const verification: AtomicOtpVerification = {
    channel: "telegram_otp",
    destination: "542379572",
    purpose: "identity_recovery",
    codeHash: "hashed-code",
    destinationHash: "hashed-destination",
    maxAttempts: 3,
  };
  const service = new IdentityRecoveryService({
    repository,
    otpService: {
      request: async (input) => {
        otpRequests.push(input);
        return { challengeId, expiresAt };
      },
      prepareAtomicVerification: async (_input, _ip, validate) => {
        await validate?.(verification);
        return verification;
      },
    },
    verifyAdminPassword: async (userId, password) =>
      userId === targetUserId && password === "admin-secret",
    config: {
      enabled: true,
      otpTtlSeconds: 300,
      resendCooldownSeconds: 60,
      maxAttempts: 3,
    },
    clock: { now: () => currentTime },
  });
  return {
    service,
    repository,
    otpRequests,
    setTime: (time: Date) => { currentTime = time; },
  };
}

test("recovery request requires admin step-up and targets an already linked Telegram identity", async () => {
  const { service, repository, otpRequests } = createService();
  const result = await service.request(
    targetUserId,
    { currentPassword: "admin-secret", destination: " 542379572 " },
    "192.0.2.10",
  );

  assert.equal(result.challengeId, challengeId);
  assert.equal(repository.pending?.sourceUserId, sourceUserId);
  assert.equal(repository.pending?.targetUserId, targetUserId);
  assert.deepEqual(otpRequests, [{
    channel: "telegram_otp",
    destination: "542379572",
    purpose: "identity_recovery",
  }]);
});

test("incorrect admin credentials do not trigger Telegram delivery", async () => {
  const { service, repository, otpRequests } = createService();
  await assert.rejects(
    service.request(targetUserId, {
      currentPassword: "wrong",
      destination: "542379572",
    }, null),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_CREDENTIALS",
  );
  assert.equal(otpRequests.length, 0);
  assert.deepEqual(repository.failures, [{
    targetUserId,
    stage: "request",
    errorCode: "INVALID_CREDENTIALS",
    ip: null,
  }]);
});

test("recovery rejects an unlinked identity and an expired or replayed challenge", async () => {
  const repository = new MemoryRecoveryRepository();
  repository.recoverable = null;
  const { service, otpRequests, setTime } = createService(repository);

  await assert.rejects(
    service.request(targetUserId, {
      currentPassword: "admin-secret",
      destination: "542379572",
    }, null),
    (error: unknown) =>
      error instanceof DomainError && error.code === "IDENTITY_RECOVERY_NOT_ELIGIBLE",
  );
  assert.equal(otpRequests.length, 0);

  repository.recoverable = {
    id: 44,
    sourceUserId,
    providerId: "542379572",
  };
  await service.request(targetUserId, {
    currentPassword: "admin-secret",
    destination: "542379572",
  }, null);
  assert.equal(repository.pending?.channel, "telegram_otp");
  assert.equal(repository.pending?.expiresAt, expiresAt);
  setTime(new Date(expiresAt.getTime() + 1));
  await assert.rejects(
    service.verify(targetUserId, { challengeId, code: "123456" }, null),
    (error: unknown) =>
      error instanceof DomainError && error.code === "IDENTITY_RECOVERY_INVALID",
  );
  setTime(now);
  await service.verify(targetUserId, { challengeId, code: "123456" }, null);
  await assert.rejects(
    service.verify(targetUserId, { challengeId, code: "123456" }, null),
    (error: unknown) =>
      error instanceof DomainError && error.code === "IDENTITY_RECOVERY_INVALID",
  );
});

test("only one concurrent recovery verification completes", async () => {
  const { service } = createService();
  await service.request(targetUserId, {
    currentPassword: "admin-secret",
    destination: "542379572",
  }, null);
  const results = await Promise.allSettled([
    service.verify(targetUserId, { challengeId, code: "123456" }, null),
    service.verify(targetUserId, { challengeId, code: "123456" }, null),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
});
