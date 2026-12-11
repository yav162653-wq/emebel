import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaCartRepository } from "./prisma-cart.repository";

function createClientMock() {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const item = { id: 3, userId: 42, productId: 7, quantity: 5 };
  const product = {
    id: 7,
    name: "Oak Chair",
    description: "Solid oak",
    price: 3_036_800_000n,
    archivedAt: null,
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
  const transactionClient = {
    cartItem: {
      async updateMany(input: unknown) {
        calls.push({ operation: "updateMany", input });
        return { count: 1 };
      },
      async findUnique(input: unknown) {
        calls.push({ operation: "transactionFindUnique", input });
        return item;
      },
    },
  };
  const client = {
    product: {
      async findFirst(input: unknown) {
        calls.push({ operation: "productFindFirst", input });
        return { id: 7 };
      },
    },
    cartItem: {
      async findMany(input: unknown) {
        calls.push({ operation: "findMany", input });
        return [{ ...item, product }];
      },
      async upsert(input: unknown) {
        calls.push({ operation: "upsert", input });
        return item;
      },
      async findUnique(input: unknown) {
        calls.push({ operation: "findUnique", input });
        return { id: 3, userId: 42 };
      },
      async deleteMany(input: unknown) {
        calls.push({ operation: "deleteMany", input });
        return { count: 1 };
      },
    },
    async $transaction<T>(operation: (tx: unknown) => Promise<T>): Promise<T> {
      return operation(transactionClient);
    },
  };
  return { client: client as unknown as typeof db, calls };
}

test("Prisma cart repository keeps atomic quantity increments", async () => {
  const mock = createClientMock();
  const repository = new PrismaCartRepository(mock.client);

  await repository.addOrIncrement({ userId: 42, productId: 7, quantity: 2 });

  assert.deepEqual(mock.calls, [{
    operation: "upsert",
    input: {
      where: { userId_productId: { userId: 42, productId: 7 } },
      create: { userId: 42, productId: 7, quantity: 2 },
      update: { quantity: { increment: 2 } },
    },
  }]);
});

test("Prisma cart repository scopes updates and deletes to the owner", async () => {
  const mock = createClientMock();
  const repository = new PrismaCartRepository(mock.client);

  const updated = await repository.updateOwnedQuantity({
    id: 3,
    userId: 42,
    quantity: 5,
  });
  const deleted = await repository.deleteOwned({ id: 3, userId: 42 });

  assert.deepEqual(updated, { id: 3, userId: 42, productId: 7, quantity: 5 });
  assert.equal(deleted, true);
  assert.deepEqual(mock.calls, [
    { operation: "updateMany", input: { where: { id: 3, userId: 42 }, data: { quantity: 5 } } },
    { operation: "transactionFindUnique", input: { where: { id: 3, userId: 42 } } },
    { operation: "deleteMany", input: { where: { id: 3, userId: 42 } } },
  ]);
});

test("Prisma cart repository keeps user-scoped listing and clear", async () => {
  const mock = createClientMock();
  const repository = new PrismaCartRepository(mock.client);

  const items = await repository.findByUser(42);
  assert.equal(items[0]?.product.price, 3_036_800_000);
  assert.equal(items[0]?.product.material, "Oak");
  assert.deepEqual(items[0]?.product.materials, ["Oak"]);
  await repository.clearByUser(42);

  assert.deepEqual(mock.calls, [
    {
      operation: "findMany",
      input: {
        where: { userId: 42, product: { archivedAt: null } },
        include: {
          product: {
            include: { images: { orderBy: { position: "asc" } } },
          },
        },
        orderBy: { id: "asc" },
      },
    },
    { operation: "deleteMany", input: { where: { userId: 42 } } },
  ]);
});
