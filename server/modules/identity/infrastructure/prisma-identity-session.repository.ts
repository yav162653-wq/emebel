import { Prisma } from "@prisma/client";
import { DomainError } from "../../../../packages/kernel/src";
import { db } from "../../../db/client";
import type {
  AuthSessionInput,
  AuthenticatedSessionRecord,
  IdentitySessionRepository,
  IdentitySessionView,
  RotateAuthSessionInput,
  RefreshTokenRotation,
} from "../domain/identity-session";

export class PrismaIdentitySessionRepository implements IdentitySessionRepository {
  async create(input: AuthSessionInput): Promise<{ id: string }> {
    return db.$transaction(async (tx) => {
      const identity = await tx.identity.findFirst({
        where: { id: input.identityId, userId: input.userId, user: { isActive: true } },
        select: { id: true },
      });
      if (!identity) throw new DomainError("IDENTITY_NOT_FOUND", "Identity not found");

      const activeSessions = await tx.authSession.findMany({
        where: {
          identity: { userId: input.userId },
          revokedAt: null,
          expiresAt: { gt: input.lastUsedAt },
        },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      const revokeCount = Math.max(
        0,
        activeSessions.length - input.maxConcurrentSessions + 1,
      );
      if (revokeCount > 0) {
        await tx.authSession.updateMany({
          where: {
            id: { in: activeSessions.slice(0, revokeCount).map(({ id }) => id) },
            revokedAt: null,
          },
          data: { revokedAt: input.lastUsedAt },
        });
      }

      return tx.authSession.create({
        data: {
          identityId: input.identityId,
          expressSessionId: input.expressSessionId,
          deviceId: input.deviceId,
          ip: input.ip,
          userAgent: input.userAgent,
          refreshTokenHash: input.refreshTokenHash,
          lastUsedAt: input.lastUsedAt,
          expiresAt: input.expiresAt,
        },
        select: { id: true },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async rotateRefreshToken(input: RotateAuthSessionInput): Promise<RefreshTokenRotation | null> {
    return db.$transaction(async (tx) => {
      const current = await tx.authSession.findUnique({
        where: { refreshTokenHash: input.refreshTokenHash },
        select: {
          id: true,
          identityId: true,
          deviceId: true,
          expiresAt: true,
          revokedAt: true,
          lastUsedAt: true,
          identity: {
            select: {
              userId: true,
              user: { select: { isActive: true } },
            },
          },
        },
      });
      if (
        !current
        || current.revokedAt
        || current.expiresAt <= input.now
        || current.lastUsedAt.getTime() <= input.now.getTime() - input.idleTimeoutMs
        || !current.identity.user.isActive
      ) {
        return null;
      }

      const revoked = await tx.authSession.updateMany({
        where: {
          id: current.id,
          refreshTokenHash: input.refreshTokenHash,
          revokedAt: null,
          expiresAt: { gt: input.now },
          lastUsedAt: { gt: new Date(input.now.getTime() - input.idleTimeoutMs) },
        },
        data: { revokedAt: input.now, rotatedAt: input.now },
      });
      if (revoked.count !== 1) return null;

      const next = await tx.authSession.create({
        data: {
          identityId: current.identityId,
          expressSessionId: input.expressSessionId,
          deviceId: current.deviceId,
          ip: input.ip,
          userAgent: input.userAgent,
          refreshTokenHash: input.newRefreshTokenHash,
          rotatedAt: input.now,
          lastUsedAt: input.now,
          expiresAt: current.expiresAt,
        },
        select: { id: true },
      });
      return {
        ...next,
        identityId: current.identityId,
        userId: current.identity.userId,
        deviceId: current.deviceId,
        expiresAt: current.expiresAt,
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async findForAuthentication(id: string): Promise<AuthenticatedSessionRecord | null> {
    const session = await db.authSession.findUnique({
      where: { id },
      select: {
        id: true,
        identityId: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        identity: {
          select: {
            userId: true,
            user: {
              select: {
                role: true,
                isActive: true,
                attributes: true,
              },
            },
          },
        },
      },
    });
    if (!session) return null;

    return {
      id: session.id,
      identityId: session.identityId,
      userId: session.identity.userId,
      expiresAt: session.expiresAt,
      lastUsedAt: session.lastUsedAt,
      revokedAt: session.revokedAt,
      role: session.identity.user.role,
      isActive: session.identity.user.isActive,
      attributes: session.identity.user.attributes,
    };
  }

  async listForUser(userId: number): Promise<IdentitySessionView[]> {
    const sessions = await db.authSession.findMany({
      where: { identity: { userId } },
      select: {
        id: true,
        identityId: true,
        deviceId: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        identity: { select: { provider: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return sessions.map(({ identity, ...session }) => ({
      ...session,
      provider: identity.provider,
    }));
  }

  async revokeById(userId: number, sessionId: string, now: Date): Promise<number> {
    const result = await db.authSession.updateMany({
      where: {
        id: sessionId,
        revokedAt: null,
        identity: { userId },
      },
      data: { revokedAt: now },
    });
    return result.count;
  }

  async revokeForIdentity(userId: number, identityId: number, now: Date): Promise<number> {
    const identity = await db.identity.findFirst({
      where: { id: identityId, userId },
      select: { id: true },
    });
    if (!identity) throw new DomainError("IDENTITY_NOT_FOUND", "Identity not found");

    const result = await db.authSession.updateMany({
      where: { identityId, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }

  async revokeForUser(userId: number, now: Date): Promise<number> {
    const result = await db.authSession.updateMany({
      where: { identity: { userId }, revokedAt: null },
      data: { revokedAt: now },
    });
    return result.count;
  }

  async revokeByIdDirect(id: string, now: Date): Promise<void> {
    await db.authSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}
