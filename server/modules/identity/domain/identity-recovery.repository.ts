import type { AtomicOtpVerification, OtpChannel } from "./otp";

export interface RecoverableIdentity {
  id: number;
  sourceUserId: number;
  providerId: string;
}

export interface PendingIdentityRecovery {
  id: string;
  sourceUserId: number;
  targetUserId: number;
  identityId: number;
  channel: OtpChannel;
  providerId: string;
  challengeId: string;
  expiresAt: Date;
}

export interface IdentityRecoveryRepository {
  findRecoverableIdentity(
    targetUserId: number,
    channel: OtpChannel,
    providerId: string,
  ): Promise<RecoverableIdentity | null>;
  createRequest(input: {
    sourceUserId: number;
    targetUserId: number;
    identityId: number;
    channel: OtpChannel;
    providerId: string;
    challengeId: string;
    expiresAt: Date;
    now: Date;
    ip?: string | null;
  }): Promise<void>;
  findPendingRequest(
    targetUserId: number,
    challengeId: string,
    now: Date,
  ): Promise<PendingIdentityRecovery | null>;
  completeRequest(input: {
    targetUserId: number;
    challengeId: string;
    now: Date;
    verification: AtomicOtpVerification;
    ip?: string | null;
  }): Promise<boolean>;
  recordFailure(input: {
    targetUserId: number;
    stage: "request" | "verify";
    errorCode: string;
    ip?: string | null;
  }): Promise<void>;
}
