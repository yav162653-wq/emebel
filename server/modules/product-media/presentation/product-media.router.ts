import express from "express";
import type { ProductMediaStorage } from "../domain/product-media.entity";
import { isFinalProductImageKey } from "../domain/product-media.entity";
import { asyncHandler } from "../../../utils/asyncHandler";
import { NotFoundError } from "../../../utils/errors";

interface ProductMediaReadRouterOptions {
  enabled: boolean;
  storage?: Pick<ProductMediaStorage, "createReadUrl">;
}

export function createProductMediaReadRouter({
  enabled,
  storage,
}: ProductMediaReadRouterOptions) {
  const router = express.Router();
  if (!enabled) return router;
  if (!storage) {
    throw new Error("Product media read routing requires configured S3 storage");
  }

  router.get(
    "/products/:productId/:fileName",
    asyncHandler(async (req, res) => {
      const { productId, fileName } = req.params;
      if (typeof productId !== "string" || typeof fileName !== "string") {
        throw new NotFoundError("Product image");
      }
      const storageKey = `products/${productId}/${fileName}`;
      if (!/^[1-9]\d*$/.test(productId) || !isFinalProductImageKey(storageKey)) {
        throw new NotFoundError("Product image");
      }

      const signedUrl = await storage.createReadUrl(storageKey);
      res.setHeader("Cache-Control", "no-store");
      res.redirect(302, signedUrl);
    }),
  );

  return router;
}
