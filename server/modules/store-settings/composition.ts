import { createStoreSettingsService } from "./application/store-settings.service";
import { PrismaStoreSettingsRepository } from "./infrastructure/prisma-store-settings.repository";

export const storeSettingsService = createStoreSettingsService({
  repository: new PrismaStoreSettingsRepository(),
});
