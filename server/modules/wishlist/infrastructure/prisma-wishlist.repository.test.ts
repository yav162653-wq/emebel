import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaWishlistRepository } from "./prisma-wishlist.repository";

function createClientMock() {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const client = {
    product: {
      async findFirst(input: unknown) {
        calls.push({ operation: "productFindFirst", input });
        return { id: 7 };
      },
      async findMany(input: unknown) {
        calls.push({ operation: "productFindMany", input });
        return [{ id: 7 }, { id: 8 }];
      },
    },
    wishlist: {
      async findMany(input: unknown) {
        calls.push({ operation: "findMany", input });
        return [{ productId: 7 }, { productId: 8 }];
      },
      async upsert(input: unknown) {
        calls.push({ operation: "upsert", input });
        return {};
      },
      async deleteMany(input: unknown) {
        calls.push({ operation: "deleteMany", input });
        return { count: 1 };
      },
      async createMany(input: unknown) {
        calls.push({ operation: "createMany", input });
        return { count: 2 };
      },
    },
  };
  return { client: client as unknown as typeof db, calls };
}

test("Prisma wishlist repository preserves user-scoped listing and idempotent upsert", async () => {
  const mock = createClientMock();
  const repository = new PrismaWishlistRepository(mock.client);

  const ids = await repository.getIds(42);
  await repository.add(42, 7);

  assert.deepEqual(ids, [7, 8]);
  assert.deepEqual(mock.calls, [
    {
      operation: "findMany",
      input: {
        where: { userId: 42, product: { archivedAt: null } },
        select: { productId: true },
        orderBy: { createdAt: "desc" },
      },
    },
    {
      operation: "productFindFirst",
      input: {
        where: { id: 7, archivedAt: null },
        select: { id: true },
      },
    },
    {
      operation: "upsert",
      input: {
        where: { userId_productId: { userId: 42, productId: 7 } },
        update: {},
        create: { userId: 42, productId: 7 },
      },
    },
  ]);
});

test("Prisma wishlist repository scopes removal and clear to the current user", async () => {
  const mock = createClientMock();
  const repository = new PrismaWishlistRepository(mock.client);

  await repository.remove(42, 7);
  await repository.clear(42);

  assert.deepEqual(mock.calls, [
    { operation: "deleteMany", input: { where: { userId: 42, productId: 7 } } },
    { operation: "deleteMany", input: { where: { userId: 42 } } },
  ]);
});

test("Prisma wishlist sync filters missing products and inserts merge-safe rows", async () => {
  const mock = createClientMock();
  const repository = new PrismaWishlistRepository(mock.client);

  await repository.sync({ userId: 42, productIds: [7, 404, 8] });

  assert.deepEqual(mock.calls, [
    {
      operation: "productFindMany",
      input: {
        where: { id: { in: [7, 404, 8] }, archivedAt: null },
        select: { id: true },
      },
    },
    {
      operation: "createMany",
      input: {
        data: [
          { userId: 42, productId: 7 },
          { userId: 42, productId: 8 },
        ],
        skipDuplicates: true,
      },
    },
  ]);
});

test("Prisma wishlist sync skips empty inputs without querying", async () => {
  const mock = createClientMock();
  const repository = new PrismaWishlistRepository(mock.client);

  await repository.sync({ userId: 42, productIds: [] });

  assert.deepEqual(mock.calls, []);
});
