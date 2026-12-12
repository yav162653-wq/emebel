import { DomainError } from "../../../../packages/kernel/src";
import type {
  AdminStoreSettings,
  PublicStoreSettings,
  StoreSettings,
  StoreSettingsFormData,
} from "../domain/store-settings.entity";
import type { StoreSettingsRepository } from "../domain/store-settings.repository";

const EMPTY_SETTINGS: StoreSettings = {
  baseCurrency: "UZS",
  storeName: null,
  contactPhone: null,
  contactEmail: null,
  businessAddress: null,
  deliveryInstructions: null,
  paymentInstructions: null,
  footerConfig: null,
  setupCompletedAt: null,
};

function publicFields(settings: StoreSettings): PublicStoreSettings {
  return {
    baseCurrency: settings.baseCurrency,
    storeName: settings.storeName,
    contactPhone: settings.contactPhone,
    contactEmail: settings.contactEmail,
    businessAddress: settings.businessAddress,
    deliveryInstructions: settings.deliveryInstructions,
    paymentInstructions: settings.paymentInstructions,
    footerConfig: settings.footerConfig,
  };
}

export interface StoreSettingsServiceDependencies {
  repository: StoreSettingsRepository;
  now?: () => Date;
}

export function createStoreSettingsService({
  repository,
  now = () => new Date(),
}: StoreSettingsServiceDependencies) {
  return {
    async getPublic(): Promise<PublicStoreSettings> {
      return publicFields((await repository.find()) ?? EMPTY_SETTINGS);
    },

    async getAdmin(): Promise<AdminStoreSettings> {
      const [settings, productCount] = await Promise.all([
        repository.find(),
        repository.countProducts(),
      ]);
      const saved = settings ?? EMPTY_SETTINGS;
      return { ...saved, hasProducts: productCount > 0 };
    },

    async save(input: StoreSettingsFormData): Promise<AdminStoreSettings> {
      const saved = await repository.save({
        ...input,
        storeName: input.storeName || null,
        contactPhone: input.contactPhone || null,
        contactEmail: input.contactEmail || null,
        businessAddress: input.businessAddress || null,
        deliveryInstructions: input.deliveryInstructions || null,
        paymentInstructions: input.paymentInstructions || null,
      });
      return { ...saved, hasProducts: (await repository.countProducts()) > 0 };
    },

    async completeSetup(): Promise<AdminStoreSettings> {
      const [settings, productCount] = await Promise.all([
        repository.find(),
        repository.countProducts(),
      ]);
      if (
        !settings
        || !settings.storeName
        || (!settings.contactEmail && !settings.contactPhone)
        || productCount < 1
      ) {
        throw new DomainError("STORE_SETUP_INCOMPLETE", "Complete store details and add a product before finishing setup");
      }

      const completedAt = settings.setupCompletedAt ?? now();
      if (!settings.setupCompletedAt) await repository.completeSetup(completedAt);
      return { ...settings, setupCompletedAt: completedAt, hasProducts: true };
    },
  };
}

export type StoreSettingsService = ReturnType<typeof createStoreSettingsService>;
