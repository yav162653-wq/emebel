import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaProductCatalogRepository } from "./prisma-product-catalog.repository";

test("order product lookup excludes archived products", async () => {
  let query: unknown;
  const client = {
    product: {
      async findMany(input: unknown) {
        query = input;
        return [{
          id: 7,
          name: "Oak Chair",
          price: 2500n,
          currency: "UZS",
          image: "https://example.test/chair.jpg",
          stock: 5,
        }];
      },
    },
  } as unknown as typeof db;
  const repository = new PrismaProductCatalogRepository(client);

  assert.deepEqual(await repository.findOrderProducts([7]), [{
    id: 7,
    name: "Oak Chair",
    price: 2500,
    currency: "UZS",
    image: "https://example.test/chair.jpg",
    stock: 5,
  }]);
  assert.deepEqual(query, {
    where: { id: { in: [7] }, archivedAt: null },
    select: { id: true, name: true, price: true, currency: true, image: true, stock: true },
  });
});
