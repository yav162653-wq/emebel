import { createHash, randomBytes } from "node:crypto";
import { DomainError, systemClock, type Clock } from "../../../../packages/kernel/src";
import type {
  AuthSessionInput,
  IdentitySessionRepository,
  IdentitySessionView,
  RotateAuthSessionInput,
} from "../domain/identity-session";
import { SESSION_MAX_CONCURRENT, SESSION_IDLE_TIMEOUT_MS } from "../../../config/session-policy";

function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class IdentitySessionService {
  constructor(
    private readonly repository: IdentitySessionRepository,
    private readonly clock: Clock = systemClock,
    private readonly maxConcurrentSessions = SESSION_MAX_CONCURRENT,
  ) {}

  async create(
    input: Omit<AuthSessionInput, "refreshTokenHash" | "lastUsedAt" | "maxConcurrentSessions">,
  ): Promise<{ id: string; refreshToken: string }> {
    const refreshToken = randomBytes(32).toString("base64url");
    const saved = await this.repository.create({
      ...input,
      refreshTokenHash: hashRefreshToken(refreshToken),
      lastUsedAt: this.clock.now(),
      maxConcurrentSessions: this.maxConcurrentSessions,
    });
    return { ...saved, refreshToken };
  }

  async rotateRefreshToken(
    refreshToken: string,
    input: Omit<RotateAuthSessionInput, "refreshTokenHash" | "newRefreshTokenHash" | "now" | "idleTimeoutMs">,
  ): Promise<{ id: string; identityId: number; userId: number; deviceId: string; expiresAt: Date; refreshToken: string }> {
    const nextRefreshToken = randomBytes(32).toString("base64url");
    const rotated = await this.repository.rotateRefreshToken({
      ...input,
      refreshTokenHash: hashRefreshToken(refreshToken),
      newRefreshTokenHash: hashRefreshToken(nextRefreshToken),
      now: this.clock.now(),
      idleTimeoutMs: SESSION_IDLE_TIMEOUT_MS,
    });
    if (!rotated) {
      throw new DomainError("REFRESH_TOKEN_INVALID", "Refresh token is invalid or expired");
    }
    return { ...rotated, refreshToken: nextRefreshToken };
  }

  list(userId: number): Promise<IdentitySessionView[]> {
    return this.repository.listForUser(userId);
  }

  async revokeSession(userId: number, sessionId: string): Promise<void> {
    const revoked = await this.repository.revokeById(userId, sessionId, this.clock.now());
    if (!revoked) throw new DomainError("SESSION_NOT_FOUND", "Session not found");
  }

  revokeIdentitySessions(userId: number, identityId: number): Promise<number> {
    return this.repository.revokeForIdentity(userId, identityId, this.clock.now());
  }

  revokeAllSessions(userId: number): Promise<number> {
    return this.repository.revokeForUser(userId, this.clock.now());
  }

  revokeCurrentSession(sessionId: string): Promise<void> {
    return this.repository.revokeByIdDirect(sessionId, this.clock.now());
  }
}
