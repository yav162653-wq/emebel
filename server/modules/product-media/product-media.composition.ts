import { env } from "../../config/env";
import { ProductMediaCleanupWorker } from "./application/product-media-cleanup.worker";
import { S3ProductMediaStorage } from "./infrastructure/s3-product-media.storage";
import { PrismaProductMediaRepository } from "./infrastructure/prisma-product-media.repository";

export const productMediaStorage = env.PRODUCT_MEDIA_BUCKET
  && env.AWS_REGION
  && env.PRODUCT_MEDIA_BASE_URL
  ? new S3ProductMediaStorage({
      bucket: env.PRODUCT_MEDIA_BUCKET,
      region: env.AWS_REGION,
      publicBaseUrl: env.PRODUCT_MEDIA_BASE_URL,
    })
  : undefined;

export const productMediaCleanupWorker = productMediaStorage
  ? new ProductMediaCleanupWorker(
      new PrismaProductMediaRepository(),
      productMediaStorage,
    )
  : undefined;
