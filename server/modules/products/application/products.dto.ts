import type { z } from "zod";
import {
  productListQuerySchema,
  productListResponseSchema,
  productResponseSchema,
} from "../../../../lib/api-zod/src";

export type GetProductsQuery = z.infer<typeof productListQuerySchema>;
export type ProductResponseDto = z.infer<typeof productResponseSchema>;
export type ProductListResponseDto = z.infer<typeof productListResponseSchema>;
