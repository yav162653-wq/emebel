import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { fromDatabaseMoney, toDatabaseMoney } from "../../../db/money";
import { PrismaProductRepository } from "./prisma-product.repository";

function createClientMock() {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const client = {
    product: {
      async findFirst(input: unknown) {
        calls.push({ operation: "findFirst", input });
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
        archivedAt: null,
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
      include: { images: { orderBy: { position: "asc" } } },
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
        archivedAt: null,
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
    operation: "findFirst",
    input: {
      where: { id: 7, archivedAt: null },
      include: { images: { orderBy: { position: "asc" } } },
    },
  }]);
});

test("Prisma product repository converts BigInt prices to safe API numbers", async () => {
  const product = {
    id: 7,
    name: "Oak Chair",
    description: "Solid oak",
    price: 3_036_800_000n,
    category: "Seating",
    image: "https://example.test/chair.jpg",
    stock: 5,
    material: "Oak",
    materials: [],
    warranty: "5 years",
    origin: "Local",
    assembly: "Required",
    colors: ["Natural"],
    images: [],
  };
  const client = {
    product: {
      async findFirst() {
        return product;
      },
    },
  } as unknown as typeof db;
  const repository = new PrismaProductRepository(client);

  const mappedProduct = await repository.findById(7);
  assert.equal(mappedProduct?.price, 3_036_800_000);
  assert.deepEqual(mappedProduct?.materials, ["Oak"]);
});

test("database money conversions preserve large values and reject unsafe integers", () => {
  assert.equal(toDatabaseMoney(3_036_800_000, "product.price"), 3_036_800_000n);
  assert.equal(fromDatabaseMoney(3_036_800_000n, "product.price"), 3_036_800_000);
  assert.throws(() => toDatabaseMoney(Number.MAX_SAFE_INTEGER + 1, "product.price"), RangeError);
  assert.throws(
    () => fromDatabaseMoney(BigInt(Number.MAX_SAFE_INTEGER) + 1n, "order.total"),
    RangeError,
  );
});
