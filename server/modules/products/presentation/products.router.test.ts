import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import { NotFoundError } from "../../../utils/errors";
import type { Product, ProductListResult } from "../domain/product.entity";
import {
  createProductsRouter,
  type ProductsRouterService,
} from "./products.router";

const product: Product = {
  id: 7,
  name: "Oak Chair",
  description: "Solid oak chair",
  price: 120,
  category: "Seating",
  image: "chair.jpg",
  stock: 4,
  material: "Oak",
  materials: ["Oak"],
  warranty: "Lifetime",
  origin: "Studio",
  assembly: "White Glove",
  colors: ["Oak"],
  images: [],
};

function createHarness() {
  const calls: string[] = [];
  const list: ProductListResult = {
    items: [product],
    total: 1,
    nextCursor: null,
  };
  const service: ProductsRouterService = {
    async getAll(query) {
      calls.push(
        `list:${query.limit}:${query.cursor ?? "none"}:${query.category ?? "none"}:${query.search ?? "none"}`,
      );
      return list;
    },
    async getById(id) {
      calls.push(`detail:${id}`);
      if (id !== product.id) throw new NotFoundError("Product");
      return product;
    },
  };
  return { router: createProductsRouter(service), calls, list };
}

test("products router preserves public list and detail response contracts", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/products",
  });

  const list = await fetch(
    `${baseUrl}/api/products?limit=1&cursor=6&category=Seating&search=%20oak%20`,
  );
  assert.equal(list.status, 200);
  assert.deepEqual(await list.json(), harness.list);
  assert.deepEqual(harness.calls, ["list:1:6:Seating:oak"]);

  const detail = await fetch(`${baseUrl}/api/products/7`);
  assert.equal(detail.status, 200);
  assert.deepEqual(await detail.json(), product);
  assert.deepEqual(harness.calls, ["list:1:6:Seating:oak", "detail:7"]);
});

test("products router validates query and id and forwards missing details as 404", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/products",
  });

  const invalidLimit = await fetch(`${baseUrl}/api/products?limit=101`);
  assert.equal(invalidLimit.status, 400);
  const invalidCursor = await fetch(`${baseUrl}/api/products?cursor=0`);
  assert.equal(invalidCursor.status, 400);
  const invalidId = await fetch(`${baseUrl}/api/products/nope`);
  assert.equal(invalidId.status, 400);
  const missing = await fetch(`${baseUrl}/api/products/99`);
  assert.equal(missing.status, 404);
  assert.deepEqual(harness.calls, ["detail:99"]);
});
