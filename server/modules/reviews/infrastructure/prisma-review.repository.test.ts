import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaReviewRepository } from "./prisma-review.repository";

const review = {
  id: 8,
  productId: 7,
  userId: 42,
  rating: 5,
  body: "Excellent",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  user: { id: 42, name: "Member", username: "member" },
  product: { id: 7, name: "Chair" },
};

function createClientMock() {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const client = {
    review: {
      async findMany(input: unknown) {
        calls.push({ operation: "findMany", input });
        return [review];
      },
      async count(input: unknown) {
        calls.push({ operation: "count", input });
        return 14;
      },
      async aggregate(input: unknown) {
        calls.push({ operation: "aggregate", input });
        return { _avg: { rating: 4.26 }, _count: { _all: 14 } };
      },
      async findUnique(input: unknown) {
        calls.push({ operation: "findUnique", input });
        return review;
      },
      async upsert(input: unknown) {
        calls.push({ operation: "upsert", input });
        return review;
      },
      async deleteMany(input: unknown) {
        calls.push({ operation: "deleteMany", input });
        return { count: 0 };
      },
    },
  };
  return { client: client as unknown as typeof db, calls };
}

test("Prisma review repository preserves latest and product list query ordering", async () => {
  const mock = createClientMock();
  const repository = new PrismaReviewRepository(mock.client);

  await repository.getLatest(10);
  const list = await repository.getByProduct(7, { page: 2, pageSize: 5 });

  assert.deepEqual(mock.calls, [
    {
      operation: "findMany",
      input: {
        where: {
          body: { not: null },
          rating: { gte: 4 },
          product: { archivedAt: null },
        },
        include: {
          user: { select: { id: true, name: true, username: true } },
          product: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
    {
      operation: "findMany",
      input: {
        where: { productId: 7, product: { archivedAt: null } },
        include: {
          user: { select: { id: true, name: true, username: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 5,
        take: 5,
      },
    },
    {
      operation: "count",
      input: { where: { productId: 7, product: { archivedAt: null } } },
    },
  ]);
  assert.equal(list.total, 14);
  assert.equal(list.page, 2);
  assert.equal(list.pageSize, 5);
});

test("Prisma review repository uses the compound key and owner-scoped delete", async () => {
  const mock = createClientMock();
  const repository = new PrismaReviewRepository(mock.client);
  const updatedAt = new Date("2026-02-01T00:00:00.000Z");

  await repository.getMyReview(42, 7);
  await repository.upsert(42, 7, 4, undefined, updatedAt);
  const removed = await repository.remove(42, 7);

  assert.equal(removed, undefined);
  assert.deepEqual(mock.calls, [
    {
      operation: "findUnique",
      input: { where: { productId_userId: { productId: 7, userId: 42 } } },
    },
    {
      operation: "upsert",
      input: {
        where: { productId_userId: { productId: 7, userId: 42 } },
        create: { productId: 7, userId: 42, rating: 4, body: undefined },
        update: { rating: 4, body: undefined, createdAt: updatedAt },
        include: {
          user: { select: { id: true, name: true, username: true } },
        },
      },
    },
    {
      operation: "deleteMany",
      input: { where: { productId: 7, userId: 42 } },
    },
  ]);
});
