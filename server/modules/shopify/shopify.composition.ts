import { createShopifyService } from "./application/shopify.service";
import { PrismaProductCatalogRepository } from "./infrastructure/prisma-product-catalog.repository";
import { ShopifyStorefrontGatewayAdapter } from "./infrastructure/shopify-storefront.gateway";
import { createShopifyRouter } from "./presentation/shopify.router";
import { env } from "../../config/env";

export const shopifyService = createShopifyService({
  productCatalog: new PrismaProductCatalogRepository(),
  storefront: new ShopifyStorefrontGatewayAdapter(),
  productCurrencyEnabled: env.PRODUCT_CURRENCY_ENABLED,
});

export const shopifyRouter = createShopifyRouter({ service: shopifyService });
export default shopifyRouter;
