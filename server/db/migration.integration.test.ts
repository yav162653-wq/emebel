import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { db } from "./client";
import { assertIntegrationDatabaseConnection } from "../test-utils/integration-db";

test("disposable PostgreSQL has every checked-in Prisma migration applied", async () => {
  await assertIntegrationDatabaseConnection();

  const migrationDirectory = fileURLToPath(new URL("../../prisma/migrations", import.meta.url));
  const expectedMigrations = readdirSync(migrationDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const appliedMigrations = await db.$queryRaw<Array<{
    migration_name: string;
    finished_at: Date | null;
    rolled_back_at: Date | null;
  }>>`
    SELECT migration_name, finished_at, rolled_back_at
    FROM public."_prisma_migrations"
  `;
  const appliedNames = new Set(
    appliedMigrations
      .filter((migration) => migration.finished_at && !migration.rolled_back_at)
      .map((migration) => migration.migration_name),
  );

  assert.deepEqual(
    expectedMigrations.filter((name) => !appliedNames.has(name)),
    [],
    "all checked-in migrations should be applied successfully",
  );
});

test("product currency migration backfills old prices without changing amounts", async () => {
  await assertIntegrationDatabaseConnection();
  const migrationPath = fileURLToPath(new URL(
    "../../prisma/migrations/20261209230000_add_product_currency/migration.sql",
    import.meta.url,
  ));
  const statements = readFileSync(migrationPath, "utf8")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement && !/^(BEGIN|COMMIT)$/i.test(statement));

  await db.$transaction(async (transaction) => {
    await transaction.$executeRawUnsafe(
      'CREATE TEMP TABLE "products" ("id" INTEGER PRIMARY KEY, "price" BIGINT NOT NULL) ON COMMIT DROP',
    );
    await transaction.$executeRawUnsafe(
      'CREATE TEMP TABLE "orders" ("id" INTEGER PRIMARY KEY, "total" BIGINT NOT NULL) ON COMMIT DROP',
    );
    await transaction.$executeRawUnsafe(
      'CREATE TEMP TABLE "order_items" ("id" INTEGER PRIMARY KEY, "price" BIGINT NOT NULL) ON COMMIT DROP',
    );
    await transaction.$executeRawUnsafe(
      'CREATE TEMP TABLE "store_settings" ("id" TEXT PRIMARY KEY) ON COMMIT DROP',
    );
    await transaction.$executeRawUnsafe(
      'INSERT INTO "products" ("id", "price") VALUES (1, 3036800000), (2, 2500)',
    );
    await transaction.$executeRawUnsafe(
      'INSERT INTO "orders" ("id", "total") VALUES (1, 3036800000)',
    );
    await transaction.$executeRawUnsafe(
      'INSERT INTO "order_items" ("id", "price") VALUES (1, 3036800000)',
    );
    await transaction.$executeRawUnsafe(
      'INSERT INTO "store_settings" ("id") VALUES (\'default\')',
    );

    for (const statement of statements) {
      await transaction.$executeRawUnsafe(statement);
    }

    await transaction.$executeRawUnsafe(
      'INSERT INTO "products" ("id", "price") VALUES (3, 1000)',
    );
    await transaction.$executeRawUnsafe(
      'INSERT INTO "store_settings" ("id") VALUES (\'new-store\')',
    );
    const products = await transaction.$queryRawUnsafe<Array<{
      id: number;
      price: bigint;
      currency: string;
    }>>('SELECT "id", "price", "currency" FROM "products" ORDER BY "id"');
    const [order] = await transaction.$queryRawUnsafe<Array<{
      total: bigint;
      currency: string;
    }>>('SELECT "total", "currency" FROM "orders" WHERE "id" = 1');
    const [item] = await transaction.$queryRawUnsafe<Array<{
      price: bigint;
      currency: string;
    }>>('SELECT "price", "currency" FROM "order_items" WHERE "id" = 1');
    const storeSettings = await transaction.$queryRawUnsafe<Array<{
      id: string;
      baseCurrency: string;
    }>>('SELECT "id", "baseCurrency" FROM "store_settings" ORDER BY "id"');

    assert.deepEqual(products.map(({ price, currency }) => [price, currency]), [
      [3036800000n, "USD"],
      [2500n, "USD"],
      [1000n, "UZS"],
    ]);
    assert.deepEqual(order, { total: 3036800000n, currency: "USD" });
    assert.deepEqual(item, { price: 3036800000n, currency: "USD" });
    assert.deepEqual(storeSettings, [
      { id: "default", baseCurrency: "UZS" },
      { id: "new-store", baseCurrency: "UZS" },
    ]);
  });
});

test("product archiving migration preserves existing products as active", async () => {
  await assertIntegrationDatabaseConnection();
  const migrationPath = fileURLToPath(new URL(
    "../../prisma/migrations/20261210120000_add_product_archiving/migration.sql",
    import.meta.url,
  ));
  const statements = readFileSync(migrationPath, "utf8")
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement && !/^(BEGIN|COMMIT)$/i.test(statement));

  await db.$transaction(async (transaction) => {
    await transaction.$executeRawUnsafe(
      'CREATE TEMP TABLE "products" ("id" INTEGER PRIMARY KEY, "category" TEXT) ON COMMIT DROP',
    );
    await transaction.$executeRawUnsafe(
      'INSERT INTO "products" ("id") VALUES (1), (2)',
    );

    for (const statement of statements) {
      await transaction.$executeRawUnsafe(statement);
    }

    await transaction.$executeRawUnsafe(
      'INSERT INTO "products" ("id") VALUES (3)',
    );
    const products = await transaction.$queryRawUnsafe<Array<{
      id: number;
      archivedAt: Date | null;
    }>>('SELECT "id", "archivedAt" FROM "products" ORDER BY "id"');
    assert.deepEqual(products, [
      { id: 1, archivedAt: null },
      { id: 2, archivedAt: null },
      { id: 3, archivedAt: null },
    ]);

    await transaction.$executeRawUnsafe(
      'UPDATE "products" SET "archivedAt" = CURRENT_TIMESTAMP WHERE "id" = 2',
    );
    const activeCount = await transaction.$queryRawUnsafe<Array<{ count: bigint }>>(
      'SELECT COUNT(*) AS "count" FROM "products" WHERE "archivedAt" IS NULL',
    );
    assert.deepEqual(activeCount, [{ count: 2n }]);
  });
});
