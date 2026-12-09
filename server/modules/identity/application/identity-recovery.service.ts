import { DomainError, systemClock, type Clock } from "../../../../packages/kernel/src";
import type { OtpService } from "./otp.service";
import type { IdentityRecoveryRepository } from "../domain/identity-recovery.repository";
import type { OtpChannel, VerifiedOtpChallenge } from "../domain/otp";
import { normalizeOtpDestination } from "../domain/otp";

export interface IdentityRecoveryServiceConfig {
  enabled: boolean;
  otpTtlSeconds: number;
  resendCooldownSeconds: number;
  maxAttempts: number;
}

export interface IdentityRecoveryServiceDependencies {
  repository: IdentityRecoveryRepository;
  otpService: Pick<OtpService, "request" | "prepareAtomicVerification">;
  verifyAdminPassword(userId: number, password: string): Promise<boolean>;
  config: IdentityRecoveryServiceConfig;
  clock?: Clock;
}

export class IdentityRecoveryService {
  private readonly clock: Clock;

  constructor(private readonly dependencies: IdentityRecoveryServiceDependencies) {
    this.clock = dependencies.clock ?? systemClock;
  }

  getConfig(): IdentityRecoveryServiceConfig {
    return this.dependencies.config;
  }

  async request(
    targetUserId: number,
    input: { currentPassword: string; destination: string },
    ip: string | null,
  ): Promise<{ challengeId: string; expiresAt: Date }> {
    this.requireEnabled();
    if (!(await this.dependencies.verifyAdminPassword(targetUserId, input.currentPassword))) {
      await this.dependencies.repository.recordFailure({
        targetUserId,
        stage: "request",
        errorCode: "INVALID_CREDENTIALS",
        ip,
      });
      throw new DomainError("INVALID_CREDENTIALS", "Invalid credentials");
    }

    try {
      const channel: OtpChannel = "telegram_otp";
      const destination = normalizeOtpDestination(input.destination);
      const identity = await this.dependencies.repository.findRecoverableIdentity(
        targetUserId,
        channel,
        destination,
      );
      if (!identity) {
        throw new DomainError(
          "IDENTITY_RECOVERY_NOT_ELIGIBLE",
          "This identity is not eligible for recovery",
        );
      }

      const now = this.clock.now();
      const challenge = await this.dependencies.otpService.request(
        { channel, destination, purpose: "identity_recovery" },
        ip,
      );
      await this.dependencies.repository.createRequest({
        sourceUserId: identity.sourceUserId,
        targetUserId,
        identityId: identity.id,
        channel,
        providerId: identity.providerId,
        challengeId: challenge.challengeId,
        expiresAt: challenge.expiresAt,
        now,
        ip,
      });
      return challenge;
    } catch (error) {
      const errorCode = error instanceof DomainError
        ? error.code
        : "IDENTITY_RECOVERY_FAILED";
      try {
        await this.dependencies.repository.recordFailure({
          targetUserId,
          stage: "request",
          errorCode,
          ip,
        });
      } catch (auditError) {
        throw new AggregateError(
          [error, auditError],
          "Identity recovery failed and the failure could not be audited",
        );
      }
      throw error;
    }
  }

  async verify(
    targetUserId: number,
    input: { challengeId: string; code: string },
    ip: string | null,
  ): Promise<void> {
    this.requireEnabled();
    try {
      const now = this.clock.now();
      const pending = await this.dependencies.repository.findPendingRequest(
        targetUserId,
        input.challengeId,
        now,
      );
      if (!pending) {
        throw new DomainError(
          "IDENTITY_RECOVERY_INVALID",
          "Identity recovery request is invalid or expired",
        );
      }

      const verification = await this.dependencies.otpService.prepareAtomicVerification(
        {
          challengeId: pending.challengeId,
          code: input.code,
          destination: pending.providerId,
        },
        ip,
        (challenge) => this.validateChallenge(challenge, pending.channel, pending.providerId),
      );
      if (
        verification.purpose !== "identity_recovery"
        || verification.channel !== pending.channel
        || normalizeOtpDestination(verification.destination) !== pending.providerId
      ) {
        throw new DomainError("OTP_INVALID", "OTP is invalid, expired, or already used");
      }

      const completed = await this.dependencies.repository.completeRequest({
        targetUserId,
        challengeId: pending.challengeId,
        now: this.clock.now(),
        verification,
        ip,
      });
      if (!completed) {
        throw new DomainError(
          "IDENTITY_RECOVERY_INVALID",
          "Identity recovery request is invalid or expired",
        );
      }
    } catch (error) {
      const errorCode = error instanceof DomainError
        ? error.code
        : "IDENTITY_RECOVERY_FAILED";
      try {
        await this.dependencies.repository.recordFailure({
          targetUserId,
          stage: "verify",
          errorCode,
          ip,
        });
      } catch (auditError) {
        throw new AggregateError(
          [error, auditError],
          "Identity recovery failed and the failure could not be audited",
        );
      }
      throw error;
    }
  }

  private requireEnabled(): void {
    if (!this.dependencies.config.enabled) {
      throw new DomainError(
        "IDENTITY_RECOVERY_DISABLED",
        "Identity recovery is currently disabled",
      );
    }
  }

  private validateChallenge(
    challenge: VerifiedOtpChallenge,
    channel: OtpChannel,
    providerId: string,
  ): void {
    if (
      challenge.purpose !== "identity_recovery"
      || challenge.channel !== channel
      || normalizeOtpDestination(challenge.destination) !== providerId
    ) {
      throw new DomainError("OTP_INVALID", "OTP is invalid, expired, or already used");
    }
  }
}
