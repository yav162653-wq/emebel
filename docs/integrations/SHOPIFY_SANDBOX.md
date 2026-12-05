# Shopify Development-Store Verification

Use a dedicated Shopify development store and app credentials. Never run these
steps with a production store or token. Catalog synchronization changes Shopify
products, prices, inventory, and publication state.

## Preparation

1. Create a development store and a dedicated custom app with only the Admin and
   Storefront scopes required by the integration.
2. Set `SHOPIFY_SHOP_DOMAIN` and `SHOPIFY_STOREFRONT_ACCESS_TOKEN` in an
   ignored local environment file or secret manager. Do not copy credentials
   into test code or logs.
3. For the Compose catalog sync, store the Admin token in the ignored
   `secrets/shopify_admin_access_token` file and set
   `SHOPIFY_ADMIN_ACCESS_TOKEN_FILE=./secrets/shopify_admin_access_token` in
   `.env.compose`. The token is mounted only into the one-shot `shopify-sync`
   service, not the web application. Keep the token file out of source control.
4. Use a disposable local PostgreSQL database containing the products to sync.
   Set `SHOPIFY_SYNC_CONFIRM_DOMAIN` to exactly match
   `SHOPIFY_SHOP_DOMAIN`, and set `SHOPIFY_SYNC_NAMES` to a small, known list
   of product names. The sync fails closed if either confirmation is missing,
   the allowlist is empty, or a requested product is not in the local catalog.
   A full catalog sync requires explicitly setting `SHOPIFY_SYNC_ALL=true`;
   do not set it together with `SHOPIFY_SYNC_NAMES`.
5. The sync job connects as `emebel_shopify_sync`, which has `SELECT` access
   only to `public.products`. A one-shot role provisioner applies those grants
   after PostgreSQL and migrations are ready.
6. Export or otherwise snapshot the development store's product prices,
   inventory, and publication state before syncing. The sync has no automatic
   rollback; recovery from an incorrect update is a manual Shopify operation.

## Verify without a purchase

1. Run the existing mocked suite: `npx tsx --test server/config/shopifyStorefrontClient.test.ts script/shopify-admin-client.test.mjs`.
   These tests make no Shopify network requests.
2. Start the app against the development store and verify product details,
   availability, prices, and currency through the storefront integration.
3. Create a test cart and confirm the hosted checkout URL belongs to the
   development store. Stop before submitting payment or placing an order.
4. If testing Admin synchronization, run the isolated Compose job:

   ```powershell
   docker compose --env-file .env.compose `
     -f docker-compose.yml `
     -f docker-compose.shopify-sync.yml `
     --profile migrate --profile shopify-sync `
     run --rm shopify-sync
   ```

   Confirm the configured domain is the development store before running it.
   The command updates products, prices, inventory, and publication state;
   review those changes in the development store afterward.
7. Revoke test app credentials when finished and remove disposable test data.

Do not treat the mocked suite as proof of live provider availability. Record
the store, app version, tested scopes, and result, but never record tokens.
