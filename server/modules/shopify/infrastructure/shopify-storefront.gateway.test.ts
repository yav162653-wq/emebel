import assert from "node:assert/strict";
import test from "node:test";
import { ShopifyStorefrontError } from "../../../config/shopifyStorefrontClient";
import { AppError } from "../../../utils/errors";
import type { ShopifyCartInput } from "../domain/shopify.entity";
import { ShopifyStorefrontGatewayAdapter } from "./shopify-storefront.gateway";

function createGateway(response: unknown, requestError?: Error) {
  const requests: Array<{ query: string; variables?: Record<string, unknown> }> = [];
  const request = async <T>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> => {
    requests.push({ query, variables });
    if (requestError) throw requestError;
    return response as T;
  };
  return {
    gateway: new ShopifyStorefrontGatewayAdapter(request),
    requests,
  };
}

test("Storefront gateway maps catalog response without changing query limits", async () => {
  const products = [{
    title: "Oak Chair",
    variants: {
      nodes: [{
        id: "gid://shopify/ProductVariant/7",
        availableForSale: true,
        price: { amount: "120.00", currencyCode: "USD" },
      }],
    },
  }];
  const harness = createGateway({ products: { nodes: products } });

  assert.deepEqual(await harness.gateway.getProducts(), products);
  assert.match(harness.requests[0].query, /products\(first: 250\)/);
  assert.match(harness.requests[0].query, /variants\(first: 20\)/);
  assert.equal(harness.requests[0].variables, undefined);
});

test("Storefront gateway preserves cart input and user errors", async () => {
  const cartInput: ShopifyCartInput = {
    lines: [{ merchandiseId: "gid://shopify/ProductVariant/7", quantity: 2 }],
    buyerIdentity: { email: "buyer@example.com" },
  };
  const result = {
    cartCreate: {
      cart: { checkoutUrl: "https://shop.example/checkout/123" },
      userErrors: [{ field: ["lines"], message: "Invalid quantity" }],
    },
  };
  const harness = createGateway(result);

  assert.deepEqual(await harness.gateway.createCart(cartInput), {
    checkoutUrl: "https://shop.example/checkout/123",
    userErrors: result.cartCreate.userErrors,
  });
  assert.deepEqual(harness.requests[0].variables, { input: cartInput });
  assert.match(harness.requests[0].query, /mutation CartCreate/);
});

test("Storefront gateway maps transport errors and rethrows unknown errors", async () => {
  const providerError = new ShopifyStorefrontError(
    "SHOPIFY_REQUEST_TIMEOUT",
    "Shopify request timed out",
    503,
    true,
  );
  const failedGateway = createGateway(undefined, providerError).gateway;
  await assert.rejects(
    failedGateway.getProducts(),
    (error: unknown) =>
      error instanceof AppError
      && error.statusCode === 503
      && error.code === "SHOPIFY_REQUEST_TIMEOUT",
  );

  const unknownError = new Error("Unexpected failure");
  const unknownGateway = createGateway(undefined, unknownError).gateway;
  await assert.rejects(unknownGateway.getProducts(), (error) => error === unknownError);
});
