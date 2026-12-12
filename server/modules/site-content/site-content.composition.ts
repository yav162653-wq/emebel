import { createSiteContentService } from "./application/site-content.service";
import { PrismaSitePageRepository } from "./infrastructure/prisma-site-page.repository";
import {
  createAdminSitePagesRouter,
  createPublicSitePagesRouter,
} from "./presentation/site-content.router";
import { env } from "../../config/env";
import { createS3BucketOrigin } from "../../config/contentSecurityPolicy";

const allowedImageOrigins = new Set([
  ...env.IMAGE_CDN_ORIGINS,
  ...(env.APP_ORIGIN ?? "").split(",").filter(Boolean),
  ...(env.PRODUCT_MEDIA_BASE_URL ? [env.PRODUCT_MEDIA_BASE_URL] : []),
  ...(env.PRODUCT_MEDIA_BUCKET && env.AWS_REGION && env.PRODUCT_MEDIA_S3_IMG_ALLOWED
    ? [createS3BucketOrigin(env.PRODUCT_MEDIA_BUCKET, env.AWS_REGION)]
    : []),
].map((value) => new URL(value).origin));

export const siteContentService = createSiteContentService({
  repository: new PrismaSitePageRepository(),
  allowedImageOrigins,
});

export const publicSitePagesRouter = createPublicSitePagesRouter(siteContentService);
export const adminSitePagesRouter = createAdminSitePagesRouter(siteContentService);
