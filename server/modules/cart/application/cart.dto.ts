import type { z } from "zod";
import {
  cartAddSchema,
  cartUpdateSchema,
  idParamSchema,
} from "../../../../lib/api-zod/src";

export type AddCartItemDto = z.infer<typeof cartAddSchema>;
export type UpdateCartItemDto = z.infer<typeof cartUpdateSchema>;
export type CartItemId = z.infer<typeof idParamSchema>;
