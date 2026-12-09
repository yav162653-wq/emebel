import type { z } from "zod";
import type { otpChannelSchema, otpRequestSchema } from "../../../../lib/api-zod/src";

export type OtpChannel = z.infer<typeof otpChannelSchema>;
export type OtpRequest = z.infer<typeof otpRequestSchema>;

export function normalizeOtpDestination(destination: string): string {
  return destination.trim().toLowerCase();
}

export interface OtpProvider {
  readonly channel: OtpChannel;
  send(input: { destination: string; code: string; challengeId: string }): Promise<void>;
}

export interface OtpChallengeRecord {
  id: string;
  channel: OtpChannel;
  purpose: OtpRequest["purpose"];
  destinationHash: string;
  requestIpHash: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface VerifiedOtpChallenge {
  channel: OtpChannel;
  destination: string;
  purpose: OtpRequest["purpose"];
}

export interface AtomicOtpVerification {
  channel: OtpChannel;
  destination: string;
  purpose: OtpRequest["purpose"];
  codeHash: string;
  destinationHash: string;
  maxAttempts: number;
}

export interface OtpRateLimits {
  destinationMaxRequests: number;
  destinationWindowMs: number;
  ipMaxRequests: number;
  ipWindowMs: number;
}

export interface OtpChallengeRepository {
  createWithRateLimit(input: {
    channel: OtpChannel;
    purpose: OtpRequest["purpose"];
    destinationHash: string;
    requestIpHash: string;
    codeHash: string;
    maxAttempts: number;
    expiresAt: Date;
    now: Date;
    ip: string | null;
    limits: OtpRateLimits;
  }): Promise<{ id: string } | null>;
  findById(id: string): Promise<OtpChallengeRecord | null>;
  recordFailedAttempt(id: string, now: Date, maxAttempts: number, ip: string | null): Promise<number>;
  recordFailure(id: string, now: Date, ip: string | null): Promise<void>;
  consume(id: string, now: Date, maxAttempts: number, ip: string | null): Promise<boolean>;
  invalidate(id: string, now: Date): Promise<void>;
  recordDelivery(
    id: string,
    action: "OtpSent" | "OtpDelivered" | "OtpFailed",
    ip: string | null,
    detail?: { errorCode?: string; retryCount?: number },
  ): Promise<void>;
}

export interface OtpSecretHasher {
  hash(value: string): string;
  verify(value: string, expectedHash: string): boolean;
}
