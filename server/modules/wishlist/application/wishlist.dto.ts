import { z } from "zod";
import { wishlistSyncSchema } from "../../../../lib/api-zod/src";

export type WishlistSyncDto = z.infer<typeof wishlistSyncSchema>;
export type WishlistResponseDto = z.infer<typeof wishlistSyncSchema>["productIds"];
