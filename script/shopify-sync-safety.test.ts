import assert from "node:assert/strict";
import test from "node:test";
import {
  assertShopifySyncDatabaseRole,
  getShopifySyncScope,
  selectShopifyProducts,
  ShopifySyncSafetyError,
} from "./shopify-sync-safety";

const confirmedDevelopmentStore = {
  SHOPIFY_SHOP_DOMAIN: "development-store.myshopify.com",
  SHOPIFY_SYNC_CONFIRM_DOMAIN: "DEVELOPMENT-STORE.myshopify.com",
};

test("requires explicit matching store confirmation", () => {
  assert.throws(
    () => getShopifySyncScope({ SHOPIFY_SHOP_DOMAIN: "development-store.myshopify.com" }),
    ShopifySyncSafetyError,
  );
  assert.throws(
    () => getShopifySyncScope({
      ...confirmedDevelopmentStore,
      SHOPIFY_SYNC_CONFIRM_DOMAIN: "production-store.myshopify.com",
      SHOPIFY_SYNC_NAMES: "Desk",
    }),
    ShopifySyncSafetyError,
  );
});

test("requires a product allowlist unless full sync is explicitly enabled", () => {
  assert.throws(
    () => getShopifySyncScope(confirmedDevelopmentStore),
    ShopifySyncSafetyError,
  );
  assert.deepEqual(
    getShopifySyncScope({
      ...confirmedDevelopmentStore,
      SHOPIFY_SYNC_ALL: "true",
    }),
    { shopDomain: "development-store.myshopify.com" },
  );
  assert.throws(
    () => getShopifySyncScope({
      ...confirmedDevelopmentStore,
      SHOPIFY_SYNC_NAMES: "Desk",
      SHOPIFY_SYNC_ALL: "true",
    }),
    ShopifySyncSafetyError,
  );
});

test("selects only allowlisted products and rejects unknown names", () => {
  const products = [
    { name: "Oak Desk", id: 1 },
    { name: "Lounge Chair", id: 2 },
  ];

  assert.deepEqual(
    selectShopifyProducts(products, ["oak desk"]),
    [{ name: "Oak Desk", id: 1 }],
  );
  assert.throws(
    () => selectShopifyProducts(products, ["unknown item"]),
    ShopifySyncSafetyError,
  );
});

test("requires the dedicated read-only database role", () => {
  assert.doesNotThrow(() => assertShopifySyncDatabaseRole("emebel_shopify_sync"));
  assert.throws(
    () => assertShopifySyncDatabaseRole("emebel_app"),
    ShopifySyncSafetyError,
  );
});
