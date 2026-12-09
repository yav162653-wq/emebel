import { Prisma } from "@prisma/client";
import { DomainError } from "../../../../packages/kernel/src";
import { db } from "../../../db/client";
import type { IdentityRecoveryRepository } from "../domain/identity-recovery.repository";
import type { AtomicOtpVerification } from "../domain/otp";

export class PrismaIdentityRecoveryRepository implements IdentityRecoveryRepository {
  async findRecoverableIdentity(
    targetUserId: number,
    channel: "telegram_otp" | "sms_otp",
    providerId: string,
  ) {
    const identity = await db.identity.findUnique({
      where: {
        provider_providerUserId: {
          provider: channel,
          providerUserId: providerId,
        },
      },
      select: {
        id: true,
        userId: true,
        providerUserId: true,
        verifiedAt: true,
        user: { select: { role: true, isActive: true } },
      },
    });
    if (
      !identity
      || identity.userId === targetUserId
      || identity.verifiedAt === null
      || identity.user.role !== "user"
      || !identity.user.isActive
    ) return null;
    return {
      id: identity.id,
      sourceUserId: identity.userId,
      providerId: identity.providerUserId,
    };
  }

  async createRequest(input: {
    sourceUserId: number;
    targetUserId: number;
    identityId: number;
    channel: "telegram_otp" | "sms_otp";
    providerId: string;
    challengeId: string;
    expiresAt: Date;
    now: Date;
    ip?: string | null;
  }): Promise<void> {
    await db.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id: input.targetUserId, role: "admin", isActive: true },
        select: { id: true },
      });
      if (!target) {
        throw new DomainError("IDENTITY_RECOVERY_NOT_ALLOWED", "Identity recovery is not available");
      }

      const identity = await tx.identity.findFirst({
        where: {
          id: input.identityId,
          userId: input.sourceUserId,
          provider: input.channel,
          providerUserId: input.providerId,
          verifiedAt: { not: null },
          user: { is: { role: "user", isActive: true } },
        },
        select: { id: true },
      });
      const challenge = await tx.otpChallenge.findFirst({
        where: {
          id: input.challengeId,
          channel: input.channel,
          purpose: "identity_recovery",
          usedAt: null,
          expiresAt: { gt: input.now },
        },
        select: { id: true },
      });
      if (!identity || !challenge || input.sourceUserId === input.targetUserId) {
        throw new DomainError(
          "IDENTITY_RECOVERY_INVALID",
          "Identity recovery request is invalid or expired",
        );
      }

      const request = await tx.identityRecoveryRequest.create({
        data: {
          sourceUserId: input.sourceUserId,
          targetUserId: input.targetUserId,
          identityId: input.identityId,
          otpChallengeId: input.challengeId,
          expiresAt: input.expiresAt,
        },
        select: { id: true },
      });
      await tx.identityAuditLog.create({
        data: {
          actorId: input.targetUserId,
          targetIdentityId: input.identityId,
          action: "IdentityRecoveryRequested",
          ip: input.ip ?? null,
          after: {
            requestId: request.id,
            sourceUserId: input.sourceUserId,
            targetUserId: input.targetUserId,
            challengeId: input.challengeId,
          },
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async findPendingRequest(targetUserId: number, challengeId: string, now: Date) {
    const request = await db.identityRecoveryRequest.findFirst({
      where: {
        targetUserId,
        otpChallengeId: challengeId,
        completedAt: null,
        expiresAt: { gt: now },
      },
      select: {
        id: true,
        sourceUserId: true,
        targetUserId: true,
        identityId: true,
        expiresAt: true,
        otpChallenge: { select: { channel: true } },
        identity: { select: { provider: true, providerUserId: true } },
      },
    });
    if (
      !request
      || (
        request.identity.provider !== "telegram_otp"
        && request.identity.provider !== "sms_otp"
      )
      || request.otpChallenge.channel !== request.identity.provider
    ) {
      return null;
    }

    return {
      id: request.id,
      sourceUserId: request.sourceUserId,
      targetUserId: request.targetUserId,
      identityId: request.identityId,
      channel: request.identity.provider,
      providerId: request.identity.providerUserId,
      challengeId,
      expiresAt: request.expiresAt,
    };
  }

  async completeRequest(input: {
    targetUserId: number;
    challengeId: string;
    now: Date;
    verification: AtomicOtpVerification;
    ip?: string | null;
  }): Promise<boolean> {
    try {
      return await db.$transaction(async (tx) => {
        const request = await tx.identityRecoveryRequest.findFirst({
          where: {
            targetUserId: input.targetUserId,
            otpChallengeId: input.challengeId,
            completedAt: null,
            expiresAt: { gt: input.now },
          },
          select: {
            id: true,
            sourceUserId: true,
            targetUserId: true,
            identityId: true,
            identity: { select: { provider: true, providerUserId: true } },
          },
        });
        if (
          !request
          || request.identity.provider !== input.verification.channel
          || request.identity.providerUserId !== input.verification.destination
        ) {
          return false;
        }

        const challenge = await tx.otpChallenge.updateMany({
          where: {
            id: input.challengeId,
            channel: input.verification.channel,
            purpose: "identity_recovery",
            destinationHash: input.verification.destinationHash,
            codeHash: input.verification.codeHash,
            usedAt: null,
            expiresAt: { gt: input.now },
            attempts: { lt: input.verification.maxAttempts },
          },
          data: { usedAt: input.now },
        });
        if (challenge.count !== 1) {
          await tx.identityAuditLog.create({
            data: {
              action: "OtpFailed",
              ip: input.ip ?? null,
              after: { challengeId: input.challengeId },
            },
          });
          return false;
        }

        const target = await tx.user.findFirst({
          where: { id: input.targetUserId, role: "admin", isActive: true },
          select: { id: true },
        });
        const source = await tx.user.findFirst({
          where: { id: request.sourceUserId, role: "user", isActive: true },
          select: { id: true },
        });
        const identity = await tx.identity.findFirst({
          where: {
            id: request.identityId,
            userId: request.sourceUserId,
            provider: input.verification.channel,
            providerUserId: input.verification.destination,
            verifiedAt: { not: null },
          },
          select: { id: true },
        });
        if (
          !target
          || !source
          || !identity
          || request.sourceUserId === request.targetUserId
        ) {
          throw new DomainError(
            "IDENTITY_RECOVERY_INVALID",
            "Identity recovery request is invalid or expired",
          );
        }

        const sourceIdentities = await tx.identity.findMany({
          where: { userId: request.sourceUserId },
          select: { id: true },
        });
        if (sourceIdentities.length === 0) {
          throw new DomainError(
            "IDENTITY_RECOVERY_INVALID",
            "Identity recovery request is invalid or expired",
          );
        }
        await tx.authSession.updateMany({
          where: {
            identityId: { in: sourceIdentities.map(({ id }) => id) },
            revokedAt: null,
          },
          data: { revokedAt: input.now },
        });

        const moved = await tx.identity.updateMany({
          where: {
            id: request.identityId,
            userId: request.sourceUserId,
          },
          data: { userId: request.targetUserId, lastUsedAt: input.now },
        });
        if (moved.count !== 1) {
          throw new DomainError(
            "IDENTITY_RECOVERY_INVALID",
            "Identity recovery request is invalid or expired",
          );
        }

        const completed = await tx.identityRecoveryRequest.updateMany({
          where: {
            id: request.id,
            completedAt: null,
            expiresAt: { gt: input.now },
          },
          data: { completedAt: input.now },
        });
        if (completed.count !== 1) {
          throw new DomainError(
            "IDENTITY_RECOVERY_INVALID",
            "Identity recovery request is invalid or expired",
          );
        }

        await tx.identityAuditLog.createMany({
          data: [
            {
              actorId: request.targetUserId,
              targetIdentityId: request.identityId,
              action: "OtpVerified",
              ip: input.ip ?? null,
              after: { challengeId: input.challengeId },
            },
            {
              actorId: request.targetUserId,
              targetIdentityId: request.identityId,
              action: "IdentityRecovered",
              ip: input.ip ?? null,
              before: { userId: request.sourceUserId },
              after: {
                userId: request.targetUserId,
                requestId: request.id,
              },
            },
          ],
        });
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError
        && error.code === "P2034"
      ) {
        return false;
      }
      throw error;
    }
  }

  async recordFailure(input: {
    targetUserId: number;
    stage: "request" | "verify";
    errorCode: string;
    ip?: string | null;
  }): Promise<void> {
    await db.identityAuditLog.create({
      data: {
        actorId: input.targetUserId,
        action: "IdentityRecoveryFailed",
        ip: input.ip ?? null,
        after: {
          stage: input.stage,
          errorCode: input.errorCode,
        },
      },
    });
  }
}
