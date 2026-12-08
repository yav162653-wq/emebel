import { Prisma } from "@prisma/client";
import { db } from "../../../db/client";
import { otpRequestSchema } from "../../../../lib/api-zod/src";
import type {
  OtpChallengeRecord,
  OtpChallengeRepository,
  OtpRequest,
  OtpRateLimits,
} from "../domain/otp";

export class PrismaOtpChallengeRepository implements OtpChallengeRepository {
  async createWithRateLimit(input: {
    channel: OtpChallengeRecord["channel"];
    purpose: OtpRequest["purpose"];
    destinationHash: string;
    requestIpHash: string;
    codeHash: string;
    maxAttempts: number;
    expiresAt: Date;
    now: Date;
    ip: string | null;
    limits: OtpRateLimits;
  }): Promise<{ id: string } | null> {
    return db.$transaction(async (tx) => {
      const destinationWindow = new Date(input.now.getTime() - input.limits.destinationWindowMs);
      const ipWindow = new Date(input.now.getTime() - input.limits.ipWindowMs);
      const [destinationCount, ipCount] = await Promise.all([
        tx.otpChallenge.count({
          where: {
            destinationHash: input.destinationHash,
            createdAt: { gte: destinationWindow },
          },
        }),
        tx.otpChallenge.count({
          where: {
            requestIpHash: input.requestIpHash,
            createdAt: { gte: ipWindow },
          },
        }),
      ]);
      if (
        destinationCount >= input.limits.destinationMaxRequests
        || ipCount >= input.limits.ipMaxRequests
      ) {
        return null;
      }

      const challenge = await tx.otpChallenge.create({
        data: {
          channel: input.channel,
          purpose: input.purpose,
          destinationHash: input.destinationHash,
          requestIpHash: input.requestIpHash,
          codeHash: input.codeHash,
          maxAttempts: input.maxAttempts,
          expiresAt: input.expiresAt,
          createdAt: input.now,
        },
        select: { id: true },
      });
      await tx.identityAuditLog.create({
        data: {
          action: "OtpRequested",
          ip: input.ip,
          after: {
            challengeId: challenge.id,
            channel: input.channel,
            purpose: input.purpose,
          },
        },
      });
      return challenge;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async findById(id: string): Promise<OtpChallengeRecord | null> {
    const challenge = await db.otpChallenge.findUnique({
      where: { id },
      select: {
        id: true,
        channel: true,
        purpose: true,
        destinationHash: true,
        requestIpHash: true,
        codeHash: true,
        attempts: true,
        maxAttempts: true,
        expiresAt: true,
        usedAt: true,
      },
    });
    if (!challenge) return null;
    return {
      ...challenge,
      purpose: otpRequestSchema.shape.purpose.parse(challenge.purpose),
    };
  }

  async recordFailedAttempt(
    id: string,
    now: Date,
    maxAttempts: number,
    ip: string | null,
  ): Promise<number> {
    return db.$transaction(async (tx) => {
      const result = await tx.otpChallenge.updateMany({
        where: {
          id,
          usedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: maxAttempts },
        },
        data: { attempts: { increment: 1 } },
      });
      await tx.identityAuditLog.create({
        data: {
          action: "OtpFailed",
          ip,
          after: { challengeId: id },
        },
      });
      return result.count;
    });
  }

  async recordFailure(id: string, now: Date, ip: string | null): Promise<void> {
    await db.identityAuditLog.create({
      data: {
        action: "OtpFailed",
        targetIdentityId: null,
        ip,
        createdAt: now,
        after: { challengeId: id },
      },
    });
  }

  async consume(id: string, now: Date, maxAttempts: number, ip: string | null): Promise<boolean> {
    return db.$transaction(async (tx) => {
      const result = await tx.otpChallenge.updateMany({
        where: {
          id,
          usedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: maxAttempts },
        },
        data: { usedAt: now },
      });
      if (result.count > 0) {
        await tx.identityAuditLog.create({
          data: {
            action: "OtpVerified",
            ip,
            after: { challengeId: id },
          },
        });
      }
      return result.count > 0;
    });
  }

  async invalidate(id: string, now: Date): Promise<void> {
    await db.otpChallenge.updateMany({
      where: { id, usedAt: null },
      data: { usedAt: now },
    });
  }

  async recordDelivery(
    id: string,
    action: "OtpSent" | "OtpDelivered" | "OtpFailed",
    ip: string | null,
    detail?: { errorCode?: string; retryCount?: number },
  ): Promise<void> {
    await db.identityAuditLog.create({
      data: {
        action,
        ip,
        after: {
          challengeId: id,
          ...(detail?.errorCode ? { errorCode: detail.errorCode } : {}),
          ...(detail?.retryCount !== undefined ? { retryCount: detail.retryCount } : {}),
        },
      },
    });
  }
}
