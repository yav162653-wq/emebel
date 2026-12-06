import { Router, type RequestHandler } from "express";
import { shopifyCheckoutSchema } from "../../../../lib/api-zod/src";
import { requireAuth } from "../../../middleware/auth";
import { orderLimiter } from "../../../middleware/rateLimiter";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { ShopifyCheckoutDto } from "../application/shopify.dto";

export interface ShopifyRouterService {
  createCheckoutUrl(dto: ShopifyCheckoutDto): Promise<string>;
}

export interface ShopifyRouterDependencies {
  service: ShopifyRouterService;
  authenticate?: RequestHandler;
}

export function createShopifyRouter({
  service,
  authenticate = requireAuth,
}: ShopifyRouterDependencies) {
  const router = Router();
  router.use(authenticate);

  router.post(
    "/checkout",
    orderLimiter,
    asyncHandler(async (req, res) => {
      const dto = shopifyCheckoutSchema.parse(req.body);
      const checkoutUrl = await service.createCheckoutUrl(dto);
      res.status(200).json({ checkoutUrl });
    }),
  );

  return router;
}
