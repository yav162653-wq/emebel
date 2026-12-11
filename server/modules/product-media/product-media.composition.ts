import { env } from "../../config/env";
import { ProductMediaCleanupWorker } from "./application/product-media-cleanup.worker";
import { S3ProductMediaStorage } from "./infrastructure/s3-product-media.storage";
import { PrismaProductMediaRepository } from "./infrastructure/prisma-product-media.repository";
import { createProductMediaReadRouter } from "./presentation/product-media.router";

export const productMediaStorage = env.PRODUCT_MEDIA_BUCKET
  && env.AWS_REGION
  && env.PRODUCT_MEDIA_BASE_URL
  ? new S3ProductMediaStorage({
      bucket: env.PRODUCT_MEDIA_BUCKET,
      region: env.AWS_REGION,
      publicBaseUrl: env.PRODUCT_MEDIA_BASE_URL,
      deliveryMode: env.PRODUCT_MEDIA_DELIVERY_MODE,
    })
  : undefined;

export const productMediaReadRouter = createProductMediaReadRouter({
  enabled: env.PRODUCT_MEDIA_DELIVERY_MODE === "s3-presigned",
  storage: productMediaStorage,
});

export const productMediaCleanupWorker = productMediaStorage
  ? new ProductMediaCleanupWorker(
      new PrismaProductMediaRepository(),
      productMediaStorage,
    )
  : undefined;
