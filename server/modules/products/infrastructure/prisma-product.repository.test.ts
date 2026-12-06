import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaProductRepository } from "./prisma-product.repository";

function createClientMock() {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const client = {
    product: {
      async findUnique(input: unknown) {
        calls.push({ operation: "findUnique", input });
        return null;
      },
      async findMany(input: unknown) {
        calls.push({ operation: "findMany", input });
        return [];
      },
      async count(input: unknown) {
        calls.push({ operation: "count", input });
        return 0;
      },
    },
  };
  return { client: client as unknown as typeof db, calls };
}

test("Prisma product repository translates category, search, cursor, and sort", async () => {
  const mock = createClientMock();
  const repository = new PrismaProductRepository(mock.client);

  await repository.findWithFilter({
    category: "Seating",
    search: "oak",
    cursor: 8,
    take: 25,
  });

  assert.deepEqual(mock.calls, [{
    operation: "findMany",
    input: {
      where: {
        category: "Seating",
        OR: [
          { name: { contains: "oak", mode: "insensitive" } },
          { description: { contains: "oak", mode: "insensitive" } },
          { category: { contains: "oak", mode: "insensitive" } },
        ],
        id: { gt: 8 },
      },
      orderBy: { id: "asc" },
      take: 25,
    },
  }]);
});

test("Prisma product repository counts filters without applying the cursor", async () => {
  const mock = createClientMock();
  const repository = new PrismaProductRepository(mock.client);

  await repository.countWithFilter({ category: "Seating", search: "oak" });

  assert.deepEqual(mock.calls, [{
    operation: "count",
    input: {
      where: {
        category: "Seating",
        OR: [
          { name: { contains: "oak", mode: "insensitive" } },
          { description: { contains: "oak", mode: "insensitive" } },
          { category: { contains: "oak", mode: "insensitive" } },
        ],
      },
    },
  }]);
});

test("Prisma product repository performs detail lookup by identifier", async () => {
  const mock = createClientMock();
  const repository = new PrismaProductRepository(mock.client);

  assert.equal(await repository.findById(7), null);
  assert.deepEqual(mock.calls, [{
    operation: "findUnique",
    input: { where: { id: 7 } },
  }]);
});
