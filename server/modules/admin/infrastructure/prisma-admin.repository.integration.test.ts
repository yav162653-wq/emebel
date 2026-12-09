import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { assertIntegrationDatabaseTarget } from "../../../test-utils/integration-db";
import { PrismaAdminRepository } from "./prisma-admin.repository";

test("admin repository persists and returns prices above PostgreSQL INTEGER range", async (t) => {
  assertIntegrationDatabaseTarget();
  const repository = new PrismaAdminRepository();
  const price = 3_036_800_000;
  const product = await repository.createProduct({
    name: `Large price integration product ${process.pid}-${Date.now()}`,
    description: "Disposable integration-test product",
    price,
    currency: "USD",
    category: "integration-test",
    image: "https://example.test/large-price-product.png",
    stock: 0,
  });
  t.after(async () => {
    await db.product.delete({ where: { id: product.id } });
  });

  assert.equal(product.price, price);
  assert.equal(
    (await db.product.findUniqueOrThrow({ where: { id: product.id } })).price,
    3_036_800_000n,
  );
  assert.equal(
    (await repository.getOutOfStock()).find(({ id }) => id === product.id)?.priceCents,
    price,
  );
});
