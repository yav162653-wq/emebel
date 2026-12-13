import { logger } from "../../config/logger";
import { PrismaSiteSettingsRepository } from "./infrastructure/prisma-site-settings.repository";
import { siteSettingsCache } from "./infrastructure/valkey-site-settings-cache";
import { createSiteSettingsService } from "./application/site-settings.service";
import {
  createAdminSiteSettingsRouter,
  createPublicSiteSettingsRouter,
} from "./presentation/site-settings.router";

export const siteSettingsService = createSiteSettingsService({
  repository: new PrismaSiteSettingsRepository(),
  cache: siteSettingsCache,
  onCacheError(operation, error) {
    logger.warn(
      {
        operation,
        errorType: error instanceof Error ? error.name : "UNKNOWN_ERROR",
      },
      "Site settings cache operation failed; using the database",
    );
  },
});

export const publicSiteSettingsRouter = createPublicSiteSettingsRouter(siteSettingsService);
export const adminSiteSettingsRouter = createAdminSiteSettingsRouter(siteSettingsService);
