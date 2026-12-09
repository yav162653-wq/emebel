import assert from "node:assert/strict";
import test from "node:test";
import { ValidationError } from "../../../utils/errors";
import type { OrderRepository, OrderTransaction } from "../domain/order.repository";
import type { ProductCatalogRepository } from "../domain/product-catalog.repository";
import type { Order, OrderProductSnapshot } from "../domain/order.entity";
import {
  createOrderRequestHash,
  createOrdersService,
} from "./orders.service";
import type { CreateOrderDto, CreateOrderInput } from "./orders.dto";

const product: OrderProductSnapshot = {
  id: 7,
  name: "Oak Chair",
  price: 120,
  currency: "USD",
  image: "chair.jpg",
  stock: 5,
};

const dto: CreateOrderDto = {
  address: "12 Oak Street",
  items: [{ productId: 7, quantity: 2 }],
};

const idempotencyKey = "order-request-key-2026-001";

function createHarness({
  products = [product],
  existingOrder = null,
  transactionExistingOrder = null,
}: {
  products?: OrderProductSnapshot[];
  existingOrder?: Order | null;
  transactionExistingOrder?: Order | null;
} = {}) {
  const createInputs: Array<{
    userId: number;
    total: number;
    currency: string;
    items: CreateOrderInput["items"];
  }> = [];
  let catalogCalls = 0;
  let transactionCalls = 0;

  const transaction: OrderTransaction = {
    findOrderByIdempotencyKey: async () => transactionExistingOrder,
    reserveStock: async (productId, quantity) =>
      products.some((item) => item.id === productId && item.stock >= quantity),
    async createOrder(userId, input, key, hash) {
      createInputs.push({
        userId,
        total: input.total,
        currency: input.currency,
        items: input.items,
      });
      return {
        id: 11,
        userId,
        total: input.total,
        currency: input.currency,
        status: "Processing",
        address: input.address,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        idempotencyKey: key,
        idempotencyHash: hash,
        items: input.items.map((item, index) => ({
          id: index + 1,
          orderId: 11,
          ...item,
        })),
      };
    },
    async clearCart() {},
  };

  const orders: OrderRepository = {
    async runTransaction<T>(operation: (tx: OrderTransaction) => Promise<T>) {
      transactionCalls += 1;
      return operation(transaction);
    },
    async findByIdempotencyKey() {
      return existingOrder;
    },
    async findByUserId() {
      return [];
    },
    async findById() {
      return null;
    },
    async findAll() {
      return [];
    },
  };

  const productCatalog: ProductCatalogRepository = {
    async findOrderProducts(productIds) {
      catalogCalls += 1;
      assert.equal(new Set(productIds).size, productIds.length);
      return products;
    },
  };

  return {
    service: createOrdersService({ orders, productCatalog }),
    createInputs,
    catalogCalls: () => catalogCalls,
    transactionCalls: () => transactionCalls,
  };
}

test("application creates orders from catalog prices and snapshots", async () => {
  const harness = createHarness();

  const order = await harness.service.createOrder(42, dto, idempotencyKey);

  assert.equal(order.total, 240);
  assert.equal(order.currency, "USD");
  assert.deepEqual(order.items.map(({ productId, name, price, quantity, image }) => ({
    productId,
    name,
    price,
    quantity,
    image,
  })), [{
    productId: 7,
    name: "Oak Chair",
    price: 120,
    quantity: 2,
    image: "chair.jpg",
  }]);
  assert.deepEqual(harness.createInputs, [{
    userId: 42,
    total: 240,
    currency: "USD",
    items: [{
      productId: 7,
      name: "Oak Chair",
      price: 120,
      currency: "USD",
      quantity: 2,
      image: "chair.jpg",
    }],
  }]);
});

test("application rejects mixed-currency orders before stock reservation", async () => {
  const harness = createHarness({
    products: [product, {
      ...product,
      id: 8,
      currency: "UZS",
    }],
  });
  const mixedOrder: CreateOrderDto = {
    address: "12 Oak Street",
    items: [
      { productId: 7, quantity: 1 },
      { productId: 8, quantity: 1 },
    ],
  };

  await assert.rejects(
    harness.service.createOrder(42, mixedOrder, idempotencyKey),
    (error: unknown) =>
      error instanceof ValidationError
      && error.message === "Products with different currencies cannot be checked out together",
  );
  assert.equal(harness.transactionCalls(), 0);
  assert.deepEqual(harness.createInputs, []);
});

test("idempotent replay happens before catalog lookup", async () => {
  const existingOrder: Order = {
    id: 11,
    userId: 42,
    total: 240,
    currency: "USD",
    status: "Processing",
    address: dto.address,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    idempotencyKey,
    idempotencyHash: createOrderRequestHash(dto),
    items: [],
  };
  const harness = createHarness({ existingOrder });

  const order = await harness.service.createOrder(42, dto, idempotencyKey);

  assert.equal(order, existingOrder);
  assert.equal(harness.catalogCalls(), 0);
  assert.equal(harness.transactionCalls(), 0);
});

test("idempotent retry found in the transaction succeeds after catalog stock is exhausted", async () => {
  const existingOrder: Order = {
    id: 11,
    userId: 42,
    total: 240,
    currency: "USD",
    status: "Processing",
    address: dto.address,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    idempotencyKey,
    idempotencyHash: createOrderRequestHash(dto),
    items: [],
  };
  const harness = createHarness({
    products: [{ ...product, stock: 0 }],
    transactionExistingOrder: existingOrder,
  });

  const order = await harness.service.createOrder(42, dto, idempotencyKey);

  assert.equal(order, existingOrder);
  assert.equal(harness.transactionCalls(), 1);
  assert.deepEqual(harness.createInputs, []);
});

test("missing products fail before the transaction while insufficient stock is reserved atomically", async () => {
  const missing = createHarness({ products: [] });
  await assert.rejects(
    missing.service.createOrder(42, dto, idempotencyKey),
    ValidationError,
  );
  assert.equal(missing.transactionCalls(), 0);

  const lowStock = createHarness({ products: [{ ...product, stock: 1 }] });
  await assert.rejects(
    lowStock.service.createOrder(42, dto, idempotencyKey),
    ValidationError,
  );
  assert.equal(lowStock.transactionCalls(), 1);
});

test("order totals that exceed JavaScript safe integer precision are rejected", async () => {
  const harness = createHarness({
    products: [{ ...product, price: Number.MAX_SAFE_INTEGER }],
  });

  await assert.rejects(
    harness.service.createOrder(42, dto, idempotencyKey),
    ValidationError,
  );
  assert.equal(harness.transactionCalls(), 0);
});
