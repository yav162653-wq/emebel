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

test("runtime role can read catalog images and manage product media with least privilege", async () => {
  assertDisposableConnection(runtimeUrl, "emebel_app");
  assert.equal(process.env.DATABASE_URL, runtimeUrl);

  try {
    const [product] = await db.product.findMany({
      where: { name: "Role test product" },
      take: 1,
      select: { id: true },
    });

    test("runtime role can manage localized site pages without elevated database privileges", async () => {
      assertDisposableConnection(runtimeUrl, "emebel_app");
      assert.equal(process.env.DATABASE_URL, runtimeUrl);

      const slug = `runtime-role-${Date.now()}`;
      try {
        const page = await db.sitePage.create({
          data: {
            slug,
            translations: {
              create: [{ locale: "en", title: "Runtime check", content: "Disposable fixture" }],
            },
          },
          include: { translations: true },
        });
        assert.equal(page.translations[0]?.locale, "en");

        const privileges = await db.$queryRaw<Array<{
          tableName: string;
          canSelect: boolean;
          canInsert: boolean;
          canUpdate: boolean;
          canDelete: boolean;
          canTruncate: boolean;
          canReference: boolean;
          canTrigger: boolean;
          sequenceUsage: boolean;
        }>>`
          SELECT
            cms.table_name AS "tableName",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'SELECT') AS "canSelect",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'INSERT') AS "canInsert",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'UPDATE') AS "canUpdate",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'DELETE') AS "canDelete",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'TRUNCATE') AS "canTruncate",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'REFERENCES') AS "canReference",
            has_table_privilege(current_user, format('public.%I', cms.table_name), 'TRIGGER') AS "canTrigger",
            has_sequence_privilege(
              current_user,
              pg_get_serial_sequence(format('%I.%I', 'public', cms.table_name), 'id'),
              'USAGE'
            ) AS "sequenceUsage"
          FROM (VALUES
            ('site_pages'),
            ('site_page_translations')
          ) AS cms(table_name)
          ORDER BY cms.table_name COLLATE "C"
        `;

        assert.deepEqual(privileges, [
          {
            tableName: "site_page_translations",
            canSelect: true,
            canInsert: true,
            canUpdate: true,
            canDelete: true,
            canTruncate: false,
            canReference: false,
            canTrigger: false,
            sequenceUsage: true,
          },
          {
            tableName: "site_pages",
            canSelect: true,
            canInsert: true,
            canUpdate: true,
            canDelete: true,
            canTruncate: false,
            canReference: false,
            canTrigger: false,
            sequenceUsage: true,
          },
        ]);

        await db.sitePage.delete({ where: { id: page.id } });
      } finally {
        await db.sitePage.deleteMany({ where: { slug } });
        await db.$disconnect();
      }
    });
    assert.ok(product);

    const privileges = await db.$queryRaw<Array<{
      tableName: string;
      canSelect: boolean;
      canInsert: boolean;
      canUpdate: boolean;
      canDelete: boolean;
      canTruncate: boolean;
      canReference: boolean;
      canTrigger: boolean;
      sequenceUsage: boolean;
      sequenceSelect: boolean;
      sequenceUpdate: boolean;
    }>>`
      SELECT
        media.table_name AS "tableName",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'SELECT') AS "canSelect",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'INSERT') AS "canInsert",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'UPDATE') AS "canUpdate",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'DELETE') AS "canDelete",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'TRUNCATE') AS "canTruncate",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'REFERENCES') AS "canReference",
        has_table_privilege(current_user, format('public.%I', media.table_name), 'TRIGGER') AS "canTrigger",
        has_sequence_privilege(
          current_user,
          pg_get_serial_sequence(format('%I.%I', 'public', media.table_name), 'id'),
          'USAGE'
        ) AS "sequenceUsage",
        has_sequence_privilege(
          current_user,
          pg_get_serial_sequence(format('%I.%I', 'public', media.table_name), 'id'),
          'SELECT'
        ) AS "sequenceSelect",
        has_sequence_privilege(
          current_user,
          pg_get_serial_sequence(format('%I.%I', 'public', media.table_name), 'id'),
          'UPDATE'
        ) AS "sequenceUpdate"
      FROM (VALUES
        ('product_images'),
        ('product_image_uploads'),
        ('product_image_cleanup')
      ) AS media(table_name)
      ORDER BY media.table_name
    `;

    assert.deepEqual(privileges, [
      {
        tableName: "product_image_cleanup",
        canSelect: true,
        canInsert: true,
        canUpdate: true,
        canDelete: true,
        canTruncate: false,
        canReference: false,
        canTrigger: false,
        sequenceUsage: true,
        sequenceSelect: false,
        sequenceUpdate: false,
      },
      {
        tableName: "product_images",
        canSelect: true,
        canInsert: true,
        canUpdate: false,
        canDelete: true,
        canTruncate: false,
        canReference: false,
        canTrigger: false,
        sequenceUsage: true,
        sequenceSelect: false,
        sequenceUpdate: false,
      },
      {
        tableName: "product_image_uploads",
        canSelect: true,
        canInsert: true,
        canUpdate: true,
        canDelete: true,
        canTruncate: false,
        canReference: false,
        canTrigger: false,
        sequenceUsage: true,
        sequenceSelect: false,
        sequenceUpdate: false,
      },
    ]);

    const nonce = `${process.pid}-${Date.now()}`;
    const image = await db.productImage.create({
      data: {
        productId: product.id,
        sourceUrl: `https://example.test/role-test-${nonce}.jpg`,
        altText: "Runtime role integration image",
        position: 0,
      },
    });
    const catalogProducts = await db.product.findMany({
      where: { id: product.id },
      take: 1,
      include: { images: { orderBy: { position: "asc" } } },
    });
    assert.equal(catalogProducts[0]?.images[0]?.id, image.id);

    const upload = await db.productImageUpload.create({
      data: {
        productId: product.id,
        storageKey: `runtime-role/${nonce}/upload`,
        contentType: "image/jpeg",
        contentLength: 1,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const cleanup = await db.productImageCleanup.upsert({
      where: { storageKey: `runtime-role/${nonce}/cleanup` },
      create: {
        productId: product.id,
        uploadId: upload.id,
        storageKey: `runtime-role/${nonce}/cleanup`,
        nextAttemptAt: new Date(),
      },
      update: {
        uploadId: upload.id,
        nextAttemptAt: new Date(),
      },
    });
    assert.equal(
      (await db.productImageCleanup.findMany({ where: { id: cleanup.id } })).length,
      1,
    );
    const retriedCleanup = await db.productImageCleanup.update({
      where: { id: cleanup.id },
      data: { attemptCount: { increment: 1 }, lastErrorCode: "ROLE_TEST" },
    });
    assert.equal(retriedCleanup.attemptCount, 1);
    await db.productImageCleanup.delete({ where: { id: cleanup.id } });

    const consumedUploads = await db.productImageUpload.updateMany({
      where: { id: upload.id, productId: product.id },
      data: { consumedAt: new Date() },
    });
    assert.equal(consumedUploads.count, 1);
    await db.productImageUpload.deleteMany({ where: { id: upload.id } });
    await db.productImage.delete({ where: { id: image.id } });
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
