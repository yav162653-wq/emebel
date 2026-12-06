import { Router } from "express";
import {
  idParamSchema,
  productListQuerySchema,
} from "../../../../lib/api-zod/src";
import { apiLimiter } from "../../../middleware/rateLimiter";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { Product, ProductListResult } from "../domain/product.entity";
import type { GetProductsQuery } from "../application/products.dto";

export interface ProductsRouterService {
  getAll(query: GetProductsQuery): Promise<ProductListResult>;
  getById(id: number): Promise<Product>;
}

export function createProductsRouter(service: ProductsRouterService) {
  const router = Router();

  router.get(
    "/",
    apiLimiter,
    asyncHandler(async (req, res) => {
      const query = productListQuerySchema.parse(req.query);
      const products = await service.getAll(query);
      res.json(products);
    }),
  );

  router.get(
    "/:id",
    apiLimiter,
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const product = await service.getById(id);
      res.json(product);
    }),
  );

  return router;
}
