import { createShopifyService } from "./application/shopify.service";
import { PrismaProductCatalogRepository } from "./infrastructure/prisma-product-catalog.repository";
import { ShopifyStorefrontGatewayAdapter } from "./infrastructure/shopify-storefront.gateway";
import { createShopifyRouter } from "./presentation/shopify.router";

export const shopifyService = createShopifyService({
  productCatalog: new PrismaProductCatalogRepository(),
  storefront: new ShopifyStorefrontGatewayAdapter(),
});

export const shopifyRouter = createShopifyRouter({ service: shopifyService });
export default shopifyRouter;
