import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaAdminStaffRepository } from "../../admin/infrastructure/prisma-admin-staff.repository";
import { PrismaIdentityRepository } from "./prisma-identity.repository";
import { PrismaIdentitySessionRepository } from "./prisma-identity-session.repository";

const enabled = Boolean(process.env.IDENTITY_SESSION_TEST_DATABASE_URL);

test("Prisma identity sessions enforce caps, idle expiry, refresh rotation, and active accounts", {
  skip: !enabled,
}, async () => {
  const repository = new PrismaIdentitySessionRepository();
  const now = new Date();
  const user = await db.user.create({ data: { name: "Session Integration", role: "user" } });
  try {
    const identity = await db.identity.create({
      data: {
        userId: user.id,
        provider: "sms_otp",
        providerUserId: `session-test-${user.id}`,
      },
    });
    const createSession = (suffix: string, lastUsedAt = now, expiresAt = new Date(now.getTime() + 8 * 60 * 60 * 1000)) => repository.create({
      userId: user.id,
      identityId: identity.id,
      expressSessionId: `express-${user.id}-${suffix}`,
      deviceId: `device-${user.id}`,
      ip: null,
      userAgent: null,
      refreshTokenHash: `refresh-hash-${user.id}-${suffix}`,
      lastUsedAt,
      maxConcurrentSessions: 2,
      expiresAt,
    });

    const first = await createSession("1");
    await createSession("2");
    const third = await createSession("3");
    assert.ok((await db.authSession.findUniqueOrThrow({ where: { id: first.id } })).revokedAt);
    assert.equal(
      await db.authSession.count({ where: { identity: { userId: user.id }, revokedAt: null } }),
      2,
    );

    const rotated = await repository.rotateRefreshToken({
      refreshTokenHash: `refresh-hash-${user.id}-3`,
      newRefreshTokenHash: `refresh-hash-${user.id}-rotated`,
      expressSessionId: `express-${user.id}-rotated`,
      ip: null,
      userAgent: null,
      now,
      idleTimeoutMs: 30 * 60 * 1000,
    });
    assert.ok(rotated);
    const oldSession = await db.authSession.findUniqueOrThrow({ where: { id: third.id } });
    assert.ok(oldSession.revokedAt);
    assert.ok(oldSession.rotatedAt);
    assert.equal(
      await repository.rotateRefreshToken({
        refreshTokenHash: `refresh-hash-${user.id}-3`,
        newRefreshTokenHash: `refresh-hash-${user.id}-replay`,
        expressSessionId: `express-${user.id}-replay`,
        ip: null,
        userAgent: null,
        now,
        idleTimeoutMs: 30 * 60 * 1000,
      }),
      null,
    );

    await createSession("idle", new Date(now.getTime() - 31 * 60 * 1000));
    assert.equal(
      await repository.rotateRefreshToken({
        refreshTokenHash: `refresh-hash-${user.id}-idle`,
        newRefreshTokenHash: `refresh-hash-${user.id}-idle-next`,
        expressSessionId: `express-${user.id}-idle-next`,
        ip: null,
        userAgent: null,
        now,
        idleTimeoutMs: 30 * 60 * 1000,
      }),
      null,
    );

    await createSession("absolute-expired", now, new Date(now.getTime() - 1));
    assert.equal(
      await repository.rotateRefreshToken({
        refreshTokenHash: `refresh-hash-${user.id}-absolute-expired`,
        newRefreshTokenHash: `refresh-hash-${user.id}-absolute-expired-next`,
        expressSessionId: `express-${user.id}-absolute-expired-next`,
        ip: null,
        userAgent: null,
        now,
        idleTimeoutMs: 30 * 60 * 1000,
      }),
      null,
    );

    assert.ok(await repository.revokeForUser(user.id, now) > 0);
    await db.user.update({ where: { id: user.id }, data: { isActive: false } });
    assert.equal(
      await repository.rotateRefreshToken({
        refreshTokenHash: `refresh-hash-${user.id}-rotated`,
        newRefreshTokenHash: `refresh-hash-${user.id}-inactive-next`,
        expressSessionId: `express-${user.id}-inactive-next`,
        ip: null,
        userAgent: null,
        now,
        idleTimeoutMs: 30 * 60 * 1000,
      }),
      null,
    );

    await db.user.update({ where: { id: user.id }, data: { isActive: true } });
    const identityRepository = new PrismaIdentityRepository();
    const challenge = await db.otpChallenge.create({
      data: {
        channel: "sms_otp",
        purpose: "link",
        destinationHash: "integration-destination-hash",
        requestIpHash: "integration-ip-hash",
        codeHash: "integration-code-hash",
        expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        usedAt: now,
      },
    });
    const tokenHash = `integration-link-token-${user.id}`;
    await identityRepository.createIdentityLinkRequest({
      userId: user.id,
      provider: "sms_otp",
      providerId: `+99890${user.id}`,
      challengeId: challenge.id,
      tokenHash,
      expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
    });
    assert.equal(
      await db.identityAuditLog.count({
        where: { actorId: user.id, action: "IdentityLinkRequested" },
      }),
      1,
    );
    const pending = await identityRepository.findIdentityLinkRequest(user.id, tokenHash, now);
    assert.equal(pending?.challengeId, challenge.id);
    const linkedIdentity = await identityRepository.confirmIdentityLink({
      userId: user.id,
      provider: "sms_otp",
      providerId: `+99890${user.id}`,
      challengeId: challenge.id,
      tokenHash,
      now,
    });
    assert.ok(linkedIdentity?.verifiedAt);
    assert.equal(
      await db.identityAuditLog.count({
        where: { actorId: user.id, action: "IdentityLinked" },
      }),
      1,
    );
    const linkedAudit = await db.identityAuditLog.findFirstOrThrow({
      where: { actorId: user.id, action: "IdentityLinked" },
      select: { after: true },
    });
    const linkedAuditDetails = JSON.stringify(linkedAudit.after);
    assert.ok(linkedAuditDetails);
    assert.equal(linkedAuditDetails.includes(`+99890${user.id}`), false);
    assert.equal(linkedAuditDetails.includes(tokenHash), false);
    assert.equal(
      await identityRepository.confirmIdentityLink({
        userId: user.id,
        provider: "sms_otp",
        providerId: `+99890${user.id}`,
        challengeId: challenge.id,
        tokenHash,
        now,
      }),
      null,
    );

    const secondVerifiedIdentity = await db.identity.create({
      data: {
        userId: user.id,
        provider: "google",
        providerUserId: `verified-${user.id}`,
        verifiedAt: now,
      },
    });
    await db.identity.create({
      data: {
        userId: user.id,
        provider: "apple",
        providerUserId: `unverified-${user.id}`,
      },
    });
    await identityRepository.removeIdentity(user.id, secondVerifiedIdentity.id);
    assert.equal(
      await db.identityAuditLog.count({
        where: { actorId: user.id, action: "IdentityUnlinked" },
      }),
      1,
    );
    await assert.rejects(
      identityRepository.removeIdentity(user.id, linkedIdentity.id),
      /last identity/i,
    );

    const staffUser = await db.user.create({
      data: { name: "Staff Deactivation Integration", role: "manager" },
    });
    try {
      const staffIdentity = await db.identity.create({
        data: {
          userId: staffUser.id,
          provider: "local",
          providerUserId: `staff-${staffUser.id}`,
        },
      });
      const staffSession = await repository.create({
        userId: staffUser.id,
        identityId: staffIdentity.id,
        expressSessionId: `staff-express-${staffUser.id}`,
        deviceId: `staff-device-${staffUser.id}`,
        ip: null,
        userAgent: null,
        refreshTokenHash: `staff-refresh-${staffUser.id}`,
        lastUsedAt: now,
        maxConcurrentSessions: 5,
        expiresAt: new Date(now.getTime() + 8 * 60 * 60 * 1000),
      });
      await new PrismaAdminStaffRepository().deactivateStaff(staffUser.id, {
        actorId: user.id,
      });
      const revokedSession = await db.authSession.findUniqueOrThrow({
        where: { id: staffSession.id },
      });
      assert.ok(revokedSession.revokedAt);
    } finally {
      await db.user.delete({ where: { id: staffUser.id } });
    }
  } finally {
    await db.user.delete({ where: { id: user.id } });
  }
});
