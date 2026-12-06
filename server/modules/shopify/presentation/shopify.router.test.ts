import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import type { ShopifyCheckoutDto } from "../application/shopify.dto";
import {
  createShopifyRouter,
  type ShopifyRouterService,
} from "./shopify.router";

function createHarness() {
  const calls: ShopifyCheckoutDto[] = [];
  const service: ShopifyRouterService = {
    async createCheckoutUrl(dto) {
      calls.push(dto);
      return "https://shop.example/checkout/123";
    },
  };
  return { router: createShopifyRouter({ service }), calls };
}

test("Shopify checkout route delegates validated input and returns checkout URL", async (t) => {
  const harness = createHarness();
  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/shopify",
    userId: 42,
  });

  const response = await fetch(`${baseUrl}/api/shopify/checkout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      items: [{ productId: 7, quantity: 2 }],
      email: "buyer@example.com",
    }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    checkoutUrl: "https://shop.example/checkout/123",
  });
  assert.deepEqual(harness.calls, [{
    items: [{ productId: 7, quantity: 2 }],
    email: "buyer@example.com",
  }]);
});

test("Shopify checkout route rejects unauthenticated and malformed requests", async (t) => {
  const harness = createHarness();
  const unauthorizedUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/shopify",
  });
  const unauthorized = await fetch(`${unauthorizedUrl}/api/shopify/checkout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: [{ productId: 7, quantity: 1 }] }),
  });
  assert.equal(unauthorized.status, 401);

  const baseUrl = await startHttpTestServer(t, harness.router, {
    mountPath: "/api/shopify",
    userId: 42,
  });
  const invalid = await fetch(`${baseUrl}/api/shopify/checkout`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ items: [{ productId: 7, quantity: 51 }] }),
  });

  assert.equal(invalid.status, 400);
  assert.deepEqual(harness.calls, []);
});
