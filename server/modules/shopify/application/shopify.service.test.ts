import assert from "node:assert/strict";
import test from "node:test";
import { AppError, ConflictError, ValidationError } from "../../../utils/errors";
import type { ProductCatalogRepository } from "../domain/product-catalog.repository";
import type { ShopifyStorefrontGateway } from "../domain/shopify-storefront.gateway";
import type {
  ProductSnapshot,
  ShopifyCartInput,
  ShopifyProduct,
} from "../domain/shopify.entity";
import { createShopifyService } from "./shopify.service";
import type { ShopifyCheckoutDto } from "./shopify.dto";

const product: ProductSnapshot = {
  id: 7,
  name: "Oak Chair",
  price: 12000,
  stock: 5,
};

const shopifyProduct: ShopifyProduct = {
  title: "  oak   chair ",
  variants: {
    nodes: [{
      id: "gid://shopify/ProductVariant/7",
      availableForSale: true,
      price: { amount: "120.00", currencyCode: "USD" },
    }],
  },
};

const dto: ShopifyCheckoutDto = {
  items: [{ productId: 7, quantity: 2 }],
  email: "buyer@example.com",
};

function createHarness({
  products = [product],
  shopifyProducts = [shopifyProduct],
  checkoutUrl = "https://shop.example/checkout/123",
  userErrors = [],
}: {
  products?: ProductSnapshot[];
  shopifyProducts?: ShopifyProduct[];
  checkoutUrl?: string | null;
  userErrors?: Array<{ field?: string[]; message: string }>;
} = {}) {
  const catalogLookups: number[][] = [];
  const cartInputs: ShopifyCartInput[] = [];
  const productCatalog: ProductCatalogRepository = {
    async findProductsByIds(productIds) {
      catalogLookups.push(productIds);
      return products;
    },
  };
  const storefront: ShopifyStorefrontGateway = {
    async getProducts() {
      return shopifyProducts;
    },
    async createCart(input) {
      cartInputs.push(input);
      return { checkoutUrl, userErrors };
    },
  };

  return {
    service: createShopifyService({ productCatalog, storefront }),
    catalogLookups,
    cartInputs,
  };
}

test("application creates checkout from catalog prices and passes buyer email", async () => {
  const harness = createHarness();

  const checkoutUrl = await harness.service.createCheckoutUrl(dto);

  assert.equal(
    checkoutUrl,
    "https://shop.example/checkout/123?channel=online_store",
  );
  assert.deepEqual(harness.catalogLookups, [[7]]);
  assert.deepEqual(harness.cartInputs, [{
    lines: [{ merchandiseId: "gid://shopify/ProductVariant/7", quantity: 2 }],
    buyerIdentity: { email: "buyer@example.com" },
  }]);
});

test("application deduplicates catalog lookups but preserves repeated checkout lines", async () => {
  const harness = createHarness();
  const repeatedItems: ShopifyCheckoutDto = {
    items: [
      { productId: 7, quantity: 2 },
      { productId: 7, quantity: 1 },
    ],
  };

  await harness.service.createCheckoutUrl(repeatedItems);

  assert.deepEqual(harness.catalogLookups, [[7]]);
  assert.deepEqual(harness.cartInputs[0].lines, [
    { merchandiseId: "gid://shopify/ProductVariant/7", quantity: 2 },
    { merchandiseId: "gid://shopify/ProductVariant/7", quantity: 1 },
  ]);
});

test("application rejects missing products and insufficient stock", async () => {
  const missing = createHarness({ products: [] });
  await assert.rejects(
    missing.service.createCheckoutUrl(dto),
    ValidationError,
  );

  const lowStock = createHarness({ products: [{ ...product, stock: 1 }] });
  await assert.rejects(
    lowStock.service.createCheckoutUrl(dto),
    ValidationError,
  );
  assert.deepEqual(lowStock.cartInputs, []);
});

test("application rejects unpublished products and products without available variants", async () => {
  const unpublished = createHarness({ shopifyProducts: [] });
  await assert.rejects(
    unpublished.service.createCheckoutUrl(dto),
    (error: unknown) =>
      error instanceof AppError
      && error.statusCode === 503
      && error.code === "SHOPIFY_CATALOG_NOT_READY",
  );

  const unavailable = createHarness({
    shopifyProducts: [{
      ...shopifyProduct,
      variants: {
        nodes: [{ ...shopifyProduct.variants.nodes[0], availableForSale: false }],
      },
    }],
  });
  await assert.rejects(
    unavailable.service.createCheckoutUrl(dto),
    ConflictError,
  );
});

test("application rejects price and currency mismatches before creating a cart", async () => {
  for (const price of [
    { amount: "120.01", currencyCode: "USD" },
    { amount: "120.00", currencyCode: "CAD" },
  ]) {
    const harness = createHarness({
      shopifyProducts: [{
        ...shopifyProduct,
        variants: {
          nodes: [{ ...shopifyProduct.variants.nodes[0], price }],
        },
      }],
    });

    await assert.rejects(
      harness.service.createCheckoutUrl(dto),
      (error: unknown) =>
        error instanceof AppError
        && error.statusCode === 409
        && error.code === "SHOPIFY_PRICE_MISMATCH",
    );
    assert.deepEqual(harness.cartInputs, []);
  }
});

test("application maps cart errors and missing checkout URLs", async () => {
  const rejected = createHarness({
    userErrors: [{ field: ["lines"], message: "Invalid quantity" }],
  });
  await assert.rejects(
    rejected.service.createCheckoutUrl(dto),
    (error: unknown) =>
      error instanceof AppError
      && error.statusCode === 502
      && error.code === "SHOPIFY_CHECKOUT_ERROR",
  );

  const missingUrl = createHarness({ checkoutUrl: null });
  await assert.rejects(
    missingUrl.service.createCheckoutUrl(dto),
    (error: unknown) =>
      error instanceof AppError
      && error.statusCode === 502
      && error.code === "SHOPIFY_CHECKOUT_ERROR",
  );
});
