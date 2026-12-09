import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import type { Order } from "../domain/order.entity";
import {
  createOrdersRouter,
  type OrdersRouterService,
} from "./orders.router";
import type { CreateOrderDto } from "../application/orders.dto";

const order: Order = {
  id: 11,
  userId: 42,
  total: 240,
  currency: "USD",
  status: "Processing",
  address: "12 Oak Street",
  idempotencyKey: "order-request-key-2026-001",
  idempotencyHash: "0".repeat(64),
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  items: [],
};

function createHarness(result: Order = order) {
  const createCalls: Array<{
    userId: number;
    dto: CreateOrderDto;
    idempotencyKey: string;
  }> = [];
  const service: OrdersRouterService = {
    async createOrder(userId, dto, idempotencyKey) {
      createCalls.push({ userId, dto, idempotencyKey });
      return result;
    },
    async getByUser() {
      return [];
    },
    async getById(_userId, orderId) {
      return { ...result, id: orderId };
    },
  };
  return {
    createCalls,
    router: createOrdersRouter({ service }),
  };
}

test("order route delegates parsed input and returns a public order response", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/orders",
    userId: 42,
  });

  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "Idempotency-Key": "order-request-key-2026-001",
    },
    body: JSON.stringify({
      address: "12 Oak Street",
      items: [{ productId: 7, quantity: 2, price: 1 }],
    }),
  });

  assert.equal(response.status, 201);
  const responseOrder = await response.json();
  assert.equal(responseOrder.total, 240);
  assert.equal("idempotencyKey" in responseOrder, false);
  assert.equal("idempotencyHash" in responseOrder, false);
  assert.deepEqual(harness.createCalls, [{
    userId: 42,
    dto: {
      address: "12 Oak Street",
      items: [{ productId: 7, quantity: 2 }],
    },
    idempotencyKey: "order-request-key-2026-001",
  }]);
});

test("order route delegates repeated product lines without changing their quantities", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/orders",
    userId: 42,
  });

  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "Idempotency-Key": "order-request-key-2026-002",
    },
    body: JSON.stringify({
      address: "12 Oak Street",
      items: [
        { productId: 7, quantity: 2 },
        { productId: 7, quantity: 1 },
      ],
    }),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(harness.createCalls[0].dto.items, [
    { productId: 7, quantity: 2 },
    { productId: 7, quantity: 1 },
  ]);
});

test("order route rejects unauthenticated and malformed order requests", async (t) => {
  const harness = createHarness();
  const unauthorizedUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/orders",
  });
  const unauthorized = await fetch(`${unauthorizedUrl}/api/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "Idempotency-Key": "order-request-key-2026-005",
    },
    body: JSON.stringify({ address: "12 Oak Street", items: [{ productId: 7, quantity: 1 }] }),
  });
  assert.equal(unauthorized.status, 401);

  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/orders",
    userId: 42,
  });
  const invalid = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "Idempotency-Key": "order-request-key-2026-006",
    },
    body: JSON.stringify({ address: "", items: [{ productId: 7, quantity: 51 }] }),
  });
  assert.equal(invalid.status, 400);
  assert.deepEqual(harness.createCalls, []);
});

test("order route requires a valid idempotency key", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/orders",
    userId: 42,
  });

  const response = await fetch(`${baseUrl}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      address: "12 Oak Street",
      items: [{ productId: 7, quantity: 1 }],
    }),
  });

  assert.equal(response.status, 400);
  assert.deepEqual(harness.createCalls, []);
});

test("order read routes delegate authenticated user scope and validated ids", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/orders",
    userId: 42,
  });

  const myOrders = await fetch(`${baseUrl}/api/orders/my`);
  assert.equal(myOrders.status, 200);
  assert.deepEqual(await myOrders.json(), []);

  const byId = await fetch(`${baseUrl}/api/orders/11`);
  assert.equal(byId.status, 200);
  assert.equal((await byId.json()).id, 11);

  const invalidId = await fetch(`${baseUrl}/api/orders/not-a-number`);
  assert.equal(invalidId.status, 400);
});
