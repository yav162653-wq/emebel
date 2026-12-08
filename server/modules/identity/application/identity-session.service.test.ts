import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type {
  AuthSessionInput,
  IdentitySessionRepository,
  IdentitySessionView,
  RotateAuthSessionInput,
} from "../domain/identity-session";
import { IdentitySessionService } from "./identity-session.service";
import { SESSION_IDLE_TIMEOUT_MS } from "../../../config/session-policy";

class MemorySessionRepository implements IdentitySessionRepository {
  created: AuthSessionInput[] = [];
  rotation: RotateAuthSessionInput | null = null;
  rotationResult: {
    id: string;
    identityId: number;
    userId: number;
    deviceId: string;
    expiresAt: Date;
  } | null = {
    id: "rotated-session",
    identityId: 3,
    userId: 8,
    deviceId: "device-1",
    expiresAt: new Date("2026-01-01T12:00:00.000Z"),
  };
  revokedAt: Date | null = null;

  async create(input: AuthSessionInput) {
    this.created.push(input);
    return { id: `session-${this.created.length}` };
  }

  async rotateRefreshToken(input: RotateAuthSessionInput) {
    this.rotation = input;
    return this.rotationResult;
  }

  async findForAuthentication() {
    return null;
  }

  async listForUser(): Promise<IdentitySessionView[]> {
    return [];
  }

  async revokeById() {
    return 0;
  }

  async revokeForIdentity() {
    return 0;
  }

  async revokeForUser() {
    return 0;
  }

  async revokeByIdDirect(_id: string, now: Date) {
    this.revokedAt = now;
  }
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

test("session creation stores only a refresh-token hash and applies the concurrent limit", async () => {
  const repository = new MemorySessionRepository();
  const service = new IdentitySessionService(
    repository,
    { now: () => new Date("2026-01-01T00:00:00.000Z") },
    2,
  );
  const created = await service.create({
    userId: 8,
    identityId: 3,
    expressSessionId: "express-session-1",
    deviceId: "device-1",
    ip: null,
    userAgent: null,
    expiresAt: new Date("2026-01-01T12:00:00.000Z"),
  });

  assert.equal(repository.created[0].refreshTokenHash, hash(created.refreshToken));
  assert.notEqual(repository.created[0].refreshTokenHash, created.refreshToken);
  assert.equal(repository.created[0].maxConcurrentSessions, 2);
  assert.equal(repository.created[0].lastUsedAt.toISOString(), "2026-01-01T00:00:00.000Z");
});

test("refresh rotation hashes tokens, applies idle timeout, and rejects replay", async () => {
  const repository = new MemorySessionRepository();
  const now = new Date("2026-01-01T01:00:00.000Z");
  const service = new IdentitySessionService(repository, { now: () => now });
  const result = await service.rotateRefreshToken("old-secret-token", {
    expressSessionId: "express-session-2",
    ip: "192.0.2.1",
    userAgent: "test-agent",
  });

  assert.equal(result.id, "rotated-session");
  assert.notEqual(result.refreshToken, "old-secret-token");
  assert.equal(repository.rotation?.refreshTokenHash, hash("old-secret-token"));
  assert.equal(repository.rotation?.newRefreshTokenHash, hash(result.refreshToken));
  assert.equal(repository.rotation?.idleTimeoutMs, SESSION_IDLE_TIMEOUT_MS);
  assert.equal(repository.rotation?.now, now);

  repository.rotationResult = null;
  await assert.rejects(
    service.rotateRefreshToken("old-secret-token", {
      expressSessionId: "express-session-3",
      ip: null,
      userAgent: null,
    }),
    (error: unknown) =>
      error instanceof Error && error.message === "Refresh token is invalid or expired",
  );
});

test("session revocation records a timestamp", async () => {
  const repository = new MemorySessionRepository();
  const now = new Date("2026-01-01T02:00:00.000Z");
  const service = new IdentitySessionService(repository, { now: () => now });
  await service.revokeCurrentSession("session-1");
  assert.equal(repository.revokedAt, now);
});
