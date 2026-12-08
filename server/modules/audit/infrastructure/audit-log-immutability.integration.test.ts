import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";

const enabled = Boolean(process.env.AUDIT_IMMUTABILITY_TEST_DATABASE_URL);

test("identity and staff audit logs reject updates and deletes", {
  skip: !enabled,
}, async () => {
  const identityLog = await db.identityAuditLog.create({
    data: { action: "audit.immutability.integration" },
  });
  const staffLog = await db.staffAuditLog.create({
    data: { actorId: 1, action: "audit.immutability.integration", targetId: 1 },
  });

  await assert.rejects(
    db.$executeRaw`UPDATE identity_audit_logs SET action = 'tampered' WHERE id = ${identityLog.id}`,
    /immutable/i,
  );
  await assert.rejects(
    db.$executeRaw`DELETE FROM identity_audit_logs WHERE id = ${identityLog.id}`,
    /immutable/i,
  );
  await assert.rejects(
    db.$executeRaw`UPDATE staff_audit_logs SET action = 'tampered' WHERE id = ${staffLog.id}`,
    /immutable/i,
  );
  await assert.rejects(
    db.$executeRaw`DELETE FROM staff_audit_logs WHERE id = ${staffLog.id}`,
    /immutable/i,
  );
});
