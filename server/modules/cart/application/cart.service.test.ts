import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenError, NotFoundError } from "../../../utils/errors";
import type { CartRepository } from "../domain/cart.repository";
import type { CartItem } from "../domain/cart.entity";
import { createCartService } from "./cart.service";

const item: CartItem = { id: 3, userId: 42, productId: 7, quantity: 2 };

function createHarness(overrides: Partial<CartRepository> = {}) {
  const calls: Array<{ operation: string; input?: unknown }> = [];
  const repository: CartRepository = {
    async findProductById(productId) {
      calls.push({ operation: "findProductById", input: productId });
      return { id: productId };
    },
    async findByUser(userId) {
      calls.push({ operation: "findByUser", input: userId });
      return [];
    },
    async addOrIncrement(input) {
      calls.push({ operation: "addOrIncrement", input });
      return { ...item, ...input };
    },
    async findOwnership(id) {
      calls.push({ operation: "findOwnership", input: id });
      return { id, userId: 42 };
    },
    async updateOwnedQuantity(input) {
      calls.push({ operation: "updateOwnedQuantity", input });
      return { ...item, ...input };
    },
    async deleteOwned(input) {
      calls.push({ operation: "deleteOwned", input });
      return true;
    },
    async clearByUser(userId) {
      calls.push({ operation: "clearByUser", input: userId });
    },
    ...overrides,
  };

  return {
    service: createCartService({ repository }),
    calls,
  };
}

test("cart application service checks product then delegates atomic add", async () => {
  const harness = createHarness();

  const result = await harness.service.add(42, { productId: 7, quantity: 3 });

  assert.deepEqual(result, { id: 3, userId: 42, productId: 7, quantity: 3 });
  assert.deepEqual(harness.calls, [
    { operation: "findProductById", input: 7 },
    {
      operation: "addOrIncrement",
      input: { userId: 42, productId: 7, quantity: 3 },
    },
  ]);
});

test("cart application service does not add a missing product", async () => {
  const harness = createHarness({
    async findProductById() {
      return null;
    },
  });

  await assert.rejects(
    harness.service.add(42, { productId: 404, quantity: 1 }),
    NotFoundError,
  );
  assert.equal(
    harness.calls.some(({ operation }) => operation === "addOrIncrement"),
    false,
  );
});

test("cart application service requires ownership before mutation", async () => {
  const harness = createHarness({
    async findOwnership(id) {
      return { id, userId: 99 };
    },
  });

  await assert.rejects(harness.service.remove(42, 3), ForbiddenError);
  assert.equal(
    harness.calls.some(({ operation }) => operation === "deleteOwned"),
    false,
  );
});

test("cart application service deletes and returns null for quantity zero", async () => {
  const harness = createHarness();

  assert.equal(await harness.service.updateQuantity(42, 3, 0), null);
  assert.deepEqual(harness.calls.slice(-2), [
    { operation: "findOwnership", input: 3 },
    { operation: "deleteOwned", input: { id: 3, userId: 42 } },
  ]);
});

test("cart application service delegates positive quantity changes", async () => {
  const harness = createHarness();

  const result = await harness.service.updateQuantity(42, 3, 5);

  assert.deepEqual(result, { id: 3, userId: 42, productId: 7, quantity: 5 });
  assert.deepEqual(harness.calls.slice(-2), [
    { operation: "findOwnership", input: 3 },
    {
      operation: "updateOwnedQuantity",
      input: { id: 3, userId: 42, quantity: 5 },
    },
  ]);
});

test("cart application service handles concurrent deletion as not found", async () => {
  const harness = createHarness({
    async deleteOwned() {
      return false;
    },
  });

  await assert.rejects(harness.service.remove(42, 3), NotFoundError);
});

test("cart application service scopes clearing to the authenticated user", async () => {
  const harness = createHarness();

  await harness.service.clear(42);

  assert.deepEqual(harness.calls, [{ operation: "clearByUser", input: 42 }]);
});
