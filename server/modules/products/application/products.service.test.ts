import assert from "node:assert/strict";
import test from "node:test";
import { NotFoundError } from "../../../utils/errors";
import type { Product } from "../domain/product.entity";
import type { ProductRepository } from "../domain/product.repository";
import { createProductsService } from "./products.service";
import type { GetProductsQuery } from "./products.dto";

function createProduct(id: number): Product {
  return {
    id,
    name: `Chair ${id}`,
    description: `Oak chair ${id}`,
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
}

function createHarness({
  rows = [createProduct(7)],
  total = 1,
  product = createProduct(7),
}: {
  rows?: Product[];
  total?: number;
  product?: Product | null;
} = {}) {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const repository: ProductRepository = {
    async findWithFilter(criteria) {
      calls.push({ operation: "findWithFilter", input: criteria });
      return rows;
    },
    async countWithFilter(filter) {
      calls.push({ operation: "countWithFilter", input: filter });
      return total;
    },
    async findById(id) {
      calls.push({ operation: "findById", input: id });
      return product;
    },
  };

  return {
    service: createProductsService({ repository }),
    calls,
  };
}

test("products service requests one extra row and counts the filter without cursor", async () => {
  const rows = [createProduct(7), createProduct(8), createProduct(9)];
  const harness = createHarness({ rows, total: 14 });
  const query: GetProductsQuery = {
    limit: 2,
    cursor: 6,
    category: "Seating",
    search: "oak",
  };

  const result = await harness.service.getAll(query);

  assert.deepEqual(result, {
    items: rows.slice(0, 2),
    total: 14,
    nextCursor: 8,
  });
  assert.deepEqual(harness.calls, [
    {
      operation: "findWithFilter",
      input: {
        category: "Seating",
        search: "oak",
        cursor: 6,
        take: 3,
      },
    },
    {
      operation: "countWithFilter",
      input: { category: "Seating", search: "oak" },
    },
  ]);
});

test("products service returns null next cursor when there is no additional row", async () => {
  const harness = createHarness({ rows: [createProduct(7), createProduct(8)], total: 2 });

  const result = await harness.service.getAll({ limit: 2 });

  assert.deepEqual(result, {
    items: [createProduct(7), createProduct(8)],
    total: 2,
    nextCursor: null,
  });
});

test("products service returns a matching product detail", async () => {
  const product = createProduct(7);
  const harness = createHarness({ product });

  assert.deepEqual(await harness.service.getById(7), product);
  assert.deepEqual(harness.calls, [{ operation: "findById", input: 7 }]);
});

test("products service throws not found for a missing product", async () => {
  const harness = createHarness({ product: null });

  await assert.rejects(harness.service.getById(404), NotFoundError);
});
