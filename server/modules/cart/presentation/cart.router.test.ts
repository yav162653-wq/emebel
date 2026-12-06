import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import { NotFoundError } from "../../../utils/errors";
import type { CartItem, CartItemWithProduct } from "../domain/cart.entity";
import {
  createCartRouter,
  type CartRouterService,
} from "./cart.router";

const item: CartItem = { id: 3, userId: 42, productId: 7, quantity: 2 };

function createHarness(): { service: CartRouterService; calls: string[] } {
  const calls: string[] = [];
  const service: CartRouterService = {
    async getByUser(userId): Promise<CartItemWithProduct[]> {
      calls.push(`list:${userId}`);
      return [];
    },
    async add(userId, dto) {
      calls.push(`add:${userId}:${dto.productId}:${dto.quantity}`);
      return { ...item, userId, productId: dto.productId, quantity: dto.quantity };
    },
    async updateQuantity(userId, id, quantity) {
      calls.push(`update:${userId}:${id}:${quantity}`);
      return quantity === 0 ? null : { ...item, userId, id, quantity };
    },
    async remove(userId, id) {
      calls.push(`remove:${userId}:${id}`);
    },
    async clear(userId) {
      calls.push(`clear:${userId}`);
    },
  };
  return { service, calls };
}

test("cart router keeps authenticated CRUD responses and default add quantity", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, createCartRouter(harness.service), {
    mountPath: "/api/cart",
    userId: 42,
  });

  const list = await fetch(`${baseUrl}/api/cart`);
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), []);

  const add = await fetch(`${baseUrl}/api/cart`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ productId: 7 }),
  });
  assert.equal(add.status, 200);
  assert.deepEqual(harness.calls.slice(0, 2), ["list:42", "add:42:7:1"]);

  const removeByQuantity = await fetch(`${baseUrl}/api/cart/3`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quantity: 0 }),
  });
  assert.equal(removeByQuantity.status, 204);
  assert.equal(harness.calls[2], "update:42:3:0");

  const clear = await fetch(`${baseUrl}/api/cart`, { method: "DELETE" });
  assert.equal(clear.status, 204);
  assert.equal(harness.calls[3], "clear:42");
});

test("cart router rejects unauthenticated and invalid requests without delegation", async (t) => {
  const harness = createHarness();
  const unauthorizedUrl = await startHttpTestServer(t, createCartRouter(harness.service), {
    mountPath: "/api/cart",
  });
  const unauthorized = await fetch(`${unauthorizedUrl}/api/cart`);
  assert.equal(unauthorized.status, 401);

  const baseUrl = await startHttpTestServer(t, createCartRouter(harness.service), {
    mountPath: "/api/cart",
    userId: 42,
  });
  const invalid = await fetch(`${baseUrl}/api/cart`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ productId: 0, quantity: -1 }),
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual(harness.calls, []);
});

test("cart router maps service not-found errors to 404", async (t) => {
  const service: CartRouterService = {
    ...createHarness().service,
    async remove() {
      throw new NotFoundError("Cart item");
    },
  };
  const baseUrl = await startHttpTestServer(t, createCartRouter(service), {
    mountPath: "/api/cart",
    userId: 42,
  });

  const response = await fetch(`${baseUrl}/api/cart/404`, { method: "DELETE" });
  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, "NOT_FOUND");
});
