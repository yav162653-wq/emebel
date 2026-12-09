import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { db } from "../../db/client";
import { ordersService } from "./orders.composition";
import type { CreateOrderDto } from "./application/orders.dto";
import { createIntegrationFixture } from "../../test-utils/integration-db";

function orderInput(product: { id: number }): CreateOrderDto {
  return {
    address: "Disposable integration-test address",
    items: [{
      productId: product.id,
      quantity: 1,
    }],
  };
}

test("large product prices survive order persistence and reads exactly", async (t) => {
  const fixture = await createIntegrationFixture(1, 3_036_800_000);
  t.after(() => fixture.cleanup());

  const order = await ordersService.createOrder(
    fixture.user.id,
    orderInput(fixture.product),
    randomUUID(),
  );

  assert.equal(order.total, 3_036_800_000);
  assert.equal(order.items[0]?.price, 3_036_800_000);
  assert.equal(
    (await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true },
    })).total,
    3_036_800_000n,
  );
});

test("concurrent retries with one idempotency key create one order and reserve stock once", async (t) => {
  const fixture = await createIntegrationFixture(1);
  t.after(() => fixture.cleanup());
  const input = orderInput(fixture.product);
  const key = randomUUID();

  const orders = await Promise.all([
    ordersService.createOrder(fixture.user.id, input, key),
    ordersService.createOrder(fixture.user.id, input, key),
  ]);

  assert.equal(orders[0].id, orders[1].id);
  assert.equal(await db.order.count({ where: { userId: fixture.user.id } }), 1);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: fixture.product.id } })).stock, 0);
});

test("competing orders cannot reserve the same final stock unit", async (t) => {
  const fixture = await createIntegrationFixture(1);
  t.after(() => fixture.cleanup());
  const input = orderInput(fixture.product);

  const results = await Promise.allSettled([
    ordersService.createOrder(fixture.user.id, input, randomUUID()),
    ordersService.createOrder(fixture.user.id, input, randomUUID()),
  ]);

  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.equal(await db.order.count({ where: { userId: fixture.user.id } }), 1);
  assert.equal((await db.product.findUniqueOrThrow({ where: { id: fixture.product.id } })).stock, 0);
});
