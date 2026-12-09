import { randomInt } from "node:crypto";
import { DomainError, systemClock, type Clock } from "../../../../packages/kernel/src";
import type {
  OtpChallengeRepository,
  OtpProvider,
  OtpRateLimits,
  OtpRequest,
  OtpSecretHasher,
  AtomicOtpVerification,
  VerifiedOtpChallenge,
} from "../domain/otp";
import { normalizeOtpDestination } from "../domain/otp";

export interface OtpServiceConfig {
  ttlSeconds: number;
  maxAttempts: number;
  linkMaxAttempts?: number;
  recoveryMaxAttempts?: number;
  limits: OtpRateLimits;
}

export interface OtpServiceDependencies {
  repository: OtpChallengeRepository;
  providers: OtpProvider[];
  hasher: OtpSecretHasher;
  config: OtpServiceConfig;
  clock?: Clock;
  generateCode?: () => string;
}

export class OtpService {
  private readonly clock: Clock;
  private readonly providers: Map<OtpProvider["channel"], OtpProvider>;
  private readonly generateCode: () => string;

  constructor(private readonly dependencies: OtpServiceDependencies) {
    this.clock = dependencies.clock ?? systemClock;
    this.providers = new Map(
      dependencies.providers.map((provider) => [provider.channel, provider]),
    );
    this.generateCode = dependencies.generateCode ?? (() =>
      randomInt(0, 1_000_000).toString().padStart(6, "0"));
  }

  async request(input: OtpRequest, ip: string | null): Promise<{ challengeId: string; expiresAt: Date }> {
    const provider = this.providers.get(input.channel);
    if (!provider) {
      throw new DomainError("OTP_PROVIDER_NOT_IMPLEMENTED", "OTP delivery channel is not enabled");
    }

    const now = this.clock.now();
    const code = this.generateCode();
    const destination = normalizeOtpDestination(input.destination);
    const destinationHash = this.dependencies.hasher.hash(
      `destination:${input.channel}:${destination}`,
    );
    const requestIpHash = this.dependencies.hasher.hash(`ip:${ip ?? "unknown"}`);
    const expiresAt = new Date(now.getTime() + this.dependencies.config.ttlSeconds * 1000);
    const challenge = await this.dependencies.repository.createWithRateLimit({
      channel: input.channel,
      purpose: input.purpose,
      destinationHash,
      requestIpHash,
      codeHash: this.dependencies.hasher.hash(`code:${code}`),
      maxAttempts: input.purpose === "link"
        ? this.dependencies.config.linkMaxAttempts ?? this.dependencies.config.maxAttempts
        : input.purpose === "identity_recovery"
          ? this.dependencies.config.recoveryMaxAttempts ?? this.dependencies.config.maxAttempts
          : this.dependencies.config.maxAttempts,
      expiresAt,
      now,
      ip,
      limits: this.dependencies.config.limits,
    });
    if (!challenge) {
      throw new DomainError("OTP_RATE_LIMITED", "Too many OTP requests; try again later");
    }

    await this.dependencies.repository.recordDelivery(
      challenge.id,
      "OtpSent",
      ip,
    );
    try {
      await provider.send({
        destination: input.destination,
        code,
        challengeId: challenge.id,
      });
      await this.dependencies.repository.recordDelivery(
        challenge.id,
        "OtpDelivered",
        ip,
      );
    } catch (sendError) {
      await this.dependencies.repository.recordDelivery(
        challenge.id,
        "OtpFailed",
        ip,
        {
          errorCode: sendError instanceof DomainError ? sendError.code : "OTP_PROVIDER_UNAVAILABLE",
        },
      );
      try {
        await this.dependencies.repository.invalidate(challenge.id, this.clock.now());
      } catch (invalidateError) {
        throw new AggregateError(
          [sendError, invalidateError],
          "OTP delivery failed and the challenge could not be invalidated",
        );
      }
      throw sendError;
    }
    return { challengeId: challenge.id, expiresAt };
  }

  async verify(
    input: { challengeId: string; code: string; destination: string },
    ip: string | null,
    validate?: (challenge: VerifiedOtpChallenge) => Promise<void>,
  ): Promise<VerifiedOtpChallenge> {
    const now = this.clock.now();
    const challenge = await this.dependencies.repository.findById(input.challengeId);
    const destination = normalizeOtpDestination(input.destination);
    if (
      !challenge
      || challenge.usedAt
      || challenge.expiresAt <= now
      || challenge.attempts >= challenge.maxAttempts
    ) {
      await this.dependencies.repository.recordFailure(input.challengeId, now, ip);
      throw this.invalidCodeError();
    }

    if (!this.dependencies.hasher.verify(
      `destination:${challenge.channel}:${destination}`,
      challenge.destinationHash,
    )) {
      await this.dependencies.repository.recordFailedAttempt(
        input.challengeId,
        now,
        challenge.maxAttempts,
        ip,
      );
      throw this.invalidCodeError();
    }

    if (!this.dependencies.hasher.verify(`code:${input.code}`, challenge.codeHash)) {
      await this.dependencies.repository.recordFailedAttempt(
        input.challengeId,
        now,
        challenge.maxAttempts,
        ip,
      );
      throw this.invalidCodeError();
    }
    const verifiedChallenge = {
      channel: challenge.channel,
      destination,
      purpose: challenge.purpose,
    };
    await validate?.(verifiedChallenge);
    if (!(await this.dependencies.repository.consume(
      input.challengeId,
      now,
      challenge.maxAttempts,
      ip,
    ))) {
      throw this.invalidCodeError();
    }
    return verifiedChallenge;
  }

  async prepareAtomicVerification(
    input: { challengeId: string; code: string; destination: string },
    ip: string | null,
    validate?: (challenge: VerifiedOtpChallenge) => Promise<void> | void,
  ): Promise<AtomicOtpVerification> {
    const now = this.clock.now();
    const challenge = await this.dependencies.repository.findById(input.challengeId);
    const destination = normalizeOtpDestination(input.destination);
    if (
      !challenge
      || challenge.usedAt
      || challenge.expiresAt <= now
      || challenge.attempts >= challenge.maxAttempts
    ) {
      await this.dependencies.repository.recordFailure(input.challengeId, now, ip);
      throw this.invalidCodeError();
    }

    const destinationHash = this.dependencies.hasher.hash(
      `destination:${challenge.channel}:${destination}`,
    );
    if (
      !this.dependencies.hasher.verify(
        `destination:${challenge.channel}:${destination}`,
        challenge.destinationHash,
      )
      || !this.dependencies.hasher.verify(`code:${input.code}`, challenge.codeHash)
    ) {
      await this.dependencies.repository.recordFailedAttempt(
        input.challengeId,
        now,
        challenge.maxAttempts,
        ip,
      );
      throw this.invalidCodeError();
    }

    const verifiedChallenge: VerifiedOtpChallenge = {
      channel: challenge.channel,
      destination,
      purpose: challenge.purpose,
    };
    await validate?.(verifiedChallenge);
    return {
      ...verifiedChallenge,
      codeHash: this.dependencies.hasher.hash(`code:${input.code}`),
      destinationHash,
      maxAttempts: challenge.maxAttempts,
    };
  }

  private invalidCodeError(): DomainError {
    return new DomainError("OTP_INVALID", "OTP is invalid, expired, or already used");
  }
}
