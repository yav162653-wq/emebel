import assert from "node:assert/strict";
import test from "node:test";
import type { WishlistRepository } from "../domain/wishlist.repository";
import { createWishlistService } from "./wishlist.service";

function createRepository(
  overrides: Partial<WishlistRepository> = {},
): WishlistRepository {
  return {
    async getIds() {
      return [7, 8];
    },
    async add() {},
    async remove() {},
    async clear() {},
    async sync() {},
    ...overrides,
  };
}

test("wishlist add delegates directly without a product-existence lookup", async () => {
  const calls: unknown[] = [];
  const service = createWishlistService({
    repository: createRepository({
      async add(userId, productId) {
        calls.push({ userId, productId });
      },
    }),
  });

  await service.add(42, 404);

  assert.deepEqual(calls, [{ userId: 42, productId: 404 }]);
});

test("wishlist sync merges then returns the user's resulting product IDs", async () => {
  const calls: string[] = [];
  const service = createWishlistService({
    repository: createRepository({
      async sync(input) {
        calls.push(`sync:${input.userId}:${input.productIds.join(",")}`);
      },
      async getIds(userId) {
        calls.push(`list:${userId}`);
        return [7, 8, 9];
      },
    }),
  });

  assert.deepEqual(await service.sync(42, [9]), [7, 8, 9]);
  assert.deepEqual(calls, ["sync:42:9", "list:42"]);
});

test("wishlist remove and clear preserve the user scope", async () => {
  const calls: unknown[] = [];
  const service = createWishlistService({
    repository: createRepository({
      async remove(userId, productId) {
        calls.push({ operation: "remove", userId, productId });
      },
      async clear(userId) {
        calls.push({ operation: "clear", userId });
      },
    }),
  });

  await service.remove(42, 7);
  await service.clear(42);

  assert.deepEqual(calls, [
    { operation: "remove", userId: 42, productId: 7 },
    { operation: "clear", userId: 42 },
  ]);
});
