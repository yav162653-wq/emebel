import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { assertIntegrationDatabaseConnection } from "../../../test-utils/integration-db";
import { db } from "../../../db/client";
import { PrismaIdentityRecoveryRepository } from "./prisma-identity-recovery.repository";

const enabled = Boolean(process.env.INTEGRATION_TEST_DATABASE_URL);

test("identity recovery transfers an identity, revokes source sessions, audits safely, and rejects replay", {
  skip: !enabled,
}, async () => {
  await assertIntegrationDatabaseConnection();
  const suffix = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 300_000);
  const source = await db.user.create({
    data: { name: "Recovery Source", role: "user" },
  });
  const target = await db.user.create({
    data: { name: "Recovery Admin", role: "admin", username: `recovery-${suffix}` },
  });
  const repository = new PrismaIdentityRecoveryRepository();
  const identityIds: number[] = [];
  const challengeIds: string[] = [];

  try {
    const identity = await db.identity.create({
      data: {
        userId: source.id,
        provider: "telegram_otp",
        providerUserId: `telegram-${suffix}`,
        verifiedAt: now,
      },
    });
    identityIds.push(identity.id);
    const parallelIdentity = await db.identity.create({
      data: {
        userId: source.id,
        provider: "telegram_otp",
        providerUserId: `telegram-parallel-${suffix}`,
        verifiedAt: now,
      },
    });
    identityIds.push(parallelIdentity.id);
    const targetIdentity = await db.identity.create({
      data: {
        userId: target.id,
        provider: "local",
        providerUserId: `admin-${suffix}`,
      },
    });
    identityIds.push(targetIdentity.id);

    const sourceSession = await db.authSession.create({
      data: {
        identityId: identity.id,
        expressSessionId: `recovery-session-${suffix}`,
        deviceId: `recovery-device-${suffix}`,
        expiresAt,
      },
    });
    const challenge = await db.otpChallenge.create({
      data: {
        channel: "telegram_otp",
        purpose: "identity_recovery",
        destinationHash: "integration-destination-hash",
        requestIpHash: "integration-ip-hash",
        codeHash: "integration-code-hash",
        maxAttempts: 3,
        expiresAt,
      },
    });
    challengeIds.push(challenge.id);
    await repository.createRequest({
      sourceUserId: source.id,
      targetUserId: target.id,
      identityId: identity.id,
      channel: "telegram_otp",
      providerId: identity.providerUserId,
      challengeId: challenge.id,
      expiresAt,
      now,
      ip: "127.0.0.1",
    });
    const parallelChallenge = await db.otpChallenge.create({
      data: {
        channel: "telegram_otp",
        purpose: "identity_recovery",
        destinationHash: "parallel-destination-hash",
        requestIpHash: "integration-ip-hash",
        codeHash: "parallel-code-hash",
        maxAttempts: 3,
        expiresAt,
      },
    });
    challengeIds.push(parallelChallenge.id);
    await repository.createRequest({
      sourceUserId: source.id,
      targetUserId: target.id,
      identityId: parallelIdentity.id,
      channel: "telegram_otp",
      providerId: parallelIdentity.providerUserId,
      challengeId: parallelChallenge.id,
      expiresAt,
      now,
      ip: "127.0.0.1",
    });

    const pending = await repository.findPendingRequest(target.id, challenge.id, now);
    assert.equal(pending?.identityId, identity.id);
    assert.equal(pending?.sourceUserId, source.id);
    const verification = {
      channel: "telegram_otp" as const,
      destination: identity.providerUserId,
      purpose: "identity_recovery" as const,
      codeHash: "integration-code-hash",
      destinationHash: "integration-destination-hash",
      maxAttempts: 3,
    };

    assert.equal(await repository.completeRequest({
      targetUserId: target.id,
      challengeId: challenge.id,
      now,
      verification,
      ip: "127.0.0.1",
    }), true);
    assert.equal(await repository.completeRequest({
      targetUserId: target.id,
      challengeId: challenge.id,
      now,
      verification,
    }), false);

    const [movedIdentity, retainedSource, revokedSession, consumedChallenge, completedRequest] =
      await Promise.all([
        db.identity.findUniqueOrThrow({ where: { id: identity.id } }),
        db.user.findUniqueOrThrow({ where: { id: source.id } }),
        db.authSession.findUniqueOrThrow({ where: { id: sourceSession.id } }),
        db.otpChallenge.findUniqueOrThrow({ where: { id: challenge.id } }),
        db.identityRecoveryRequest.findUniqueOrThrow({
          where: { otpChallengeId: challenge.id },
        }),
      ]);
    assert.equal(movedIdentity.userId, target.id);
    assert.equal(retainedSource.role, "user");
    assert.equal(revokedSession.revokedAt?.getTime(), now.getTime());
    assert.equal(consumedChallenge.usedAt?.getTime(), now.getTime());
    assert.equal(completedRequest.completedAt?.getTime(), now.getTime());

    const auditRows = await db.identityAuditLog.findMany({
      where: {
        actorId: target.id,
        targetIdentityId: identity.id,
        action: { in: ["IdentityRecoveryRequested", "IdentityRecovered", "OtpVerified"] },
      },
      select: { action: true, before: true, after: true },
    });
    assert.deepEqual(
      auditRows.map(({ action }) => action).sort(),
      ["IdentityRecovered", "IdentityRecoveryRequested", "OtpVerified"].sort(),
    );
    const auditJson = JSON.stringify(auditRows);
    assert.equal(auditJson.includes(identity.providerUserId), false);
    assert.equal(auditJson.includes("integration-code-hash"), false);

    const parallelVerification = {
      channel: "telegram_otp" as const,
      destination: parallelIdentity.providerUserId,
      purpose: "identity_recovery" as const,
      codeHash: "parallel-code-hash",
      destinationHash: "parallel-destination-hash",
      maxAttempts: 3,
    };
    const parallelResults = await Promise.all([
      repository.completeRequest({
        targetUserId: target.id,
        challengeId: parallelChallenge.id,
        now,
        verification: parallelVerification,
      }),
      repository.completeRequest({
        targetUserId: target.id,
        challengeId: parallelChallenge.id,
        now,
        verification: parallelVerification,
      }),
    ]);
    assert.equal(parallelResults.filter(Boolean).length, 1);
    assert.equal(
      (await db.identity.findUniqueOrThrow({ where: { id: parallelIdentity.id } })).userId,
      target.id,
    );
  } finally {
    await db.identityRecoveryRequest.deleteMany({
      where: { OR: [{ sourceUserId: source.id }, { targetUserId: target.id }] },
    });
    await db.identityAuditLog.deleteMany({
      where: {
        OR: [
          { actorId: target.id },
          { targetIdentityId: { in: identityIds } },
        ],
      },
    });
    await db.authSession.deleteMany({ where: { identityId: { in: identityIds } } });
    await db.otpChallenge.deleteMany({ where: { id: { in: challengeIds } } });
    await db.identity.deleteMany({ where: { id: { in: identityIds } } });
    await db.user.deleteMany({ where: { id: { in: [source.id, target.id] } } });
  }
});
