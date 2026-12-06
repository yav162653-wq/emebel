import type { z } from "zod";
import {
  cartAddSchema,
  cartItemResponseSchema,
  cartListResponseSchema,
  cartUpdateSchema,
  idParamSchema,
} from "../../../../lib/api-zod/src";

export type AddCartItemDto = z.infer<typeof cartAddSchema>;
export type UpdateCartItemDto = z.infer<typeof cartUpdateSchema>;
export type CartItemId = z.infer<typeof idParamSchema>;
export type CartItemResponseDto = z.infer<typeof cartItemResponseSchema>;
export type CartListResponseDto = z.infer<typeof cartListResponseSchema>;
