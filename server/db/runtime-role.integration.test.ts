import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "pg";
import { assertRuntimeDatabaseRole, db } from "./client";

const runtimeUrl = process.env.RUNTIME_ROLE_TEST_DATABASE_URL;
const migratorUrl = process.env.MIGRATION_ROLE_TEST_DATABASE_URL;

if (!runtimeUrl || !migratorUrl) {
  throw new Error("Set both disposable runtime and migrator test database URLs");
}

function assertDisposableConnection(connectionString: string | undefined, role: string): URL {
  assert.ok(connectionString, `${role} test connection is required`);
  const url = new URL(connectionString);
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(url.hostname));
  assert.equal(url.pathname, "/emebel_test");
  assert.equal(url.port, "5435");
  assert.equal(url.username, role);
  return url;
}

test("runtime app role can perform its reviewed CRUD operations", async () => {
  assertDisposableConnection(runtimeUrl, "emebel_app");
  assert.equal(process.env.DATABASE_URL, runtimeUrl);
  assert.equal(process.env.NODE_ENV, "production");

  try {
    await assertRuntimeDatabaseRole();
    const nonce = `${process.pid}-${Date.now()}`;
    const product = await db.product.findFirstOrThrow({
      where: { name: "Role test product" },
    });
    const user = await db.user.create({
      data: { name: "Role Probe", username: `role-probe-${nonce}` },
    });
    await db.user.update({
      where: { id: user.id },
      data: { name: "Role Probe Updated" },
    });

    const identity = await db.identity.create({
      data: {
        userId: user.id,
        provider: "local",
        providerUserId: `role-probe-${nonce}`,
        credential: { create: { passwordHash: "runtime-role-probe-hash" } },
      },
    });
    assert.equal(
      (await db.credential.findUnique({
        where: { identityId: identity.id },
        select: { passwordHash: true },
      }))?.passwordHash,
      "runtime-role-probe-hash",
    );
    await db.credential.update({
      where: { identityId: identity.id },
      data: { passwordHash: "runtime-role-probe-updated-hash" },
    });

    const authSession = await db.authSession.create({
      data: {
        identityId: identity.id,
        expressSessionId: `role-probe-${nonce}`,
        deviceId: `role-probe-${nonce}`,
        refreshTokenHash: "a".repeat(64),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await db.authSession.update({
      where: { id: authSession.id },
      data: { revokedAt: new Date() },
    });

    const cartItem = await db.cartItem.create({
      data: { userId: user.id, productId: product.id, quantity: 2 },
    });
    assert.equal((await db.cartItem.findUnique({ where: { id: cartItem.id } }))?.quantity, 2);
    await db.cartItem.delete({ where: { id: cartItem.id } });

    const dbSession = await db.session.create({
      data: {
        sid: `role-probe-${nonce}`,
        sess: {},
        expire: new Date(Date.now() + 60_000),
      },
    });
    await db.session.update({
      where: { sid: dbSession.sid },
      data: { expire: new Date(Date.now() + 120_000) },
    });
    assert.ok(await db.session.findUnique({ where: { sid: dbSession.sid } }));
    await db.session.delete({ where: { sid: dbSession.sid } });

    await db.product.update({
      where: { id: product.id },
      data: { stock: { decrement: 1 } },
    });
    const order = await db.order.create({
      data: {
        userId: user.id,
        total: product.price,
        address: "Disposable role test",
        idempotencyKey: `role-probe-${nonce}`,
        idempotencyHash: "a".repeat(64),
        items: {
          create: [{
            productId: product.id,
            name: product.name,
            price: product.price,
            quantity: 1,
            image: product.image,
          }],
        },
      },
      include: { items: true },
    });
    assert.equal(order.items.length, 1);
  } finally {
    await db.$disconnect();
  }
});

test("runtime app role can insert products", async () => {
  assertDisposableConnection(runtimeUrl, "emebel_app");
  assert.equal(process.env.DATABASE_URL, runtimeUrl);

  try {
    const product = await db.product.create({
      data: {
        name: `Role Insert Probe ${process.pid}-${Date.now()}`,
        description: "Disposable runtime role insert probe",
        price: 3_036_800_000n,
        category: "Seating",
        image: "https://example.com/role-test-product.jpg",
        stock: 10,
      },
    });
    assert.ok(product.id > 0);
    assert.equal(product.price, 3_036_800_000n);
  } finally {
    await db.$disconnect();
  }
});

test("runtime app role has least-privilege OTP challenge and audit access", async () => {
  assertDisposableConnection(runtimeUrl, "emebel_app");
  assert.equal(process.env.DATABASE_URL, runtimeUrl);

  try {
    const [privileges] = await db.$queryRaw<Array<{
      otpSelect: boolean;
      otpInsert: boolean;
      otpUpdate: boolean;
      otpDelete: boolean;
      auditSelect: boolean;
      auditInsert: boolean;
      auditUpdate: boolean;
      auditDelete: boolean;
      auditSequenceUsage: boolean;
    }>>`
      SELECT
        has_table_privilege(current_user, 'public.otp_challenges', 'SELECT') AS "otpSelect",
        has_table_privilege(current_user, 'public.otp_challenges', 'INSERT') AS "otpInsert",
        has_table_privilege(current_user, 'public.otp_challenges', 'UPDATE') AS "otpUpdate",
        has_table_privilege(current_user, 'public.otp_challenges', 'DELETE') AS "otpDelete",
        has_table_privilege(current_user, 'public.identity_audit_logs', 'SELECT') AS "auditSelect",
        has_table_privilege(current_user, 'public.identity_audit_logs', 'INSERT') AS "auditInsert",
        has_table_privilege(current_user, 'public.identity_audit_logs', 'UPDATE') AS "auditUpdate",
        has_table_privilege(current_user, 'public.identity_audit_logs', 'DELETE') AS "auditDelete",
        has_sequence_privilege(current_user, 'public.identity_audit_logs_id_seq', 'USAGE') AS "auditSequenceUsage"
    `;

    assert.deepEqual(privileges, {
      otpSelect: true,
      otpInsert: true,
      otpUpdate: true,
      otpDelete: false,
      auditSelect: true,
      auditInsert: true,
      auditUpdate: false,
      auditDelete: false,
      auditSequenceUsage: true,
    });

    const challenge = await db.otpChallenge.create({
      data: {
        channel: "telegram_otp",
        purpose: "sign_in",
        destinationHash: "a".repeat(64),
        requestIpHash: "b".repeat(64),
        codeHash: "c".repeat(64),
        maxAttempts: 5,
        expiresAt: new Date(Date.now() + 5 * 60_000),
      },
      select: { id: true },
    });
    assert.equal(await db.otpChallenge.count({ where: { id: challenge.id } }), 1);
    await db.otpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: 1 },
      select: { id: true },
    });

    const auditLog = await db.identityAuditLog.create({
      data: {
        action: "OtpRequested",
        after: { challengeId: challenge.id },
      },
      select: { id: true, action: true },
    });
    assert.ok(auditLog.id > 0);
    assert.equal(auditLog.action, "OtpRequested");
  } finally {
    await db.$disconnect();
  }
});

test("runtime app role cannot perform DDL or access the migration journal", async () => {
  try {
    await assert.rejects(
      db.$executeRawUnsafe("CREATE TABLE public.runtime_role_forbidden_probe (id integer)"),
      /permission denied/i,
    );
    await assert.rejects(
      db.$queryRawUnsafe("SELECT migration_name FROM public._prisma_migrations"),
      /permission denied/i,
    );
  } finally {
    await db.$disconnect();
  }
});

test("migrator role can execute schema DDL", async () => {
  const url = assertDisposableConnection(migratorUrl, "emebel_migrator");
  const client = new Client({ connectionString: url.toString() });
  const probeName = `role_migration_probe_${process.pid}`;

  await client.connect();
  try {
    await client.query(`CREATE TABLE public.${probeName} (id integer PRIMARY KEY)`);
    await client.query(`DROP TABLE public.${probeName}`);
  } finally {
    await client.end();
  }
});
