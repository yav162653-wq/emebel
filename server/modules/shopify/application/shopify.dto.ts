import type { z } from "zod";
import {
  shopifyCheckoutResponseSchema,
  shopifyCheckoutSchema,
} from "../../../../lib/api-zod/src";

export type ShopifyCheckoutDto = z.infer<typeof shopifyCheckoutSchema>;
export type ShopifyCheckoutResponseDto = z.infer<typeof shopifyCheckoutResponseSchema>;
