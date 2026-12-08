import { DomainError } from "../../../../packages/kernel/src";
import { db } from "../../../db/client";
import type {
  AuthSessionInput,
  AuthenticatedSessionRecord,
  IdentitySessionRepository,
  IdentitySessionView,
} from "../domain/identity-session";

export class PrismaIdentitySessionRepository implements IdentitySessionRepository {
  async create(input: AuthSessionInput): Promise<{ id: string }> {
    const identity = await db.identity.findFirst({
      where: { id: input.identityId, userId: input.userId },
      select: { id: true },
    });
    if (!identity) throw new DomainError("IDENTITY_NOT_FOUND", "Identity not found");

    return db.authSession.create({
      data: {
        identityId: input.identityId,
        expressSessionId: input.expressSessionId,
        deviceId: input.deviceId,
        ip: input.ip,
        userAgent: input.userAgent,
        expiresAt: input.expiresAt,
      },
      select: { id: true },
    });
  }

  async findForAuthentication(id: string): Promise<AuthenticatedSessionRecord | null> {
    const session = await db.authSession.findUnique({
      where: { id },
      select: {
        id: true,
        identityId: true,
        expiresAt: true,
        revokedAt: true,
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
