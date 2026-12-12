import { db } from "../../../db/client";
import { footerConfigSchema } from "../../../../lib/api-zod/src";
import type {
  StoreFooterConfig,
  StoreSettings,
  StoreSettingsUpdate,
} from "../domain/store-settings.entity";
import type { StoreSettingsRepository } from "../domain/store-settings.repository";
import type { Prisma } from "@prisma/client";

const DEFAULT_ID = "default";
const settingsSelect = {
  baseCurrency: true,
  storeName: true,
  contactPhone: true,
  contactEmail: true,
  businessAddress: true,
  deliveryInstructions: true,
  paymentInstructions: true,
  footerConfig: true,
  setupCompletedAt: true,
} as const;

type PrismaSettings = Prisma.StoreSettingsGetPayload<{ select: typeof settingsSelect }>;

function footerConfigToJson(config: StoreFooterConfig): Prisma.InputJsonObject {
  return {
    sections: {
      links: config.sections.links,
      contact: config.sections.contact,
      social: config.sections.social,
    },
    socialLinks: {
      instagram: config.socialLinks.instagram,
      telegram: config.socialLinks.telegram,
      facebook: config.socialLinks.facebook,
    },
  };
}

function mapSettings(settings: PrismaSettings): StoreSettings {
  return {
    ...settings,
    footerConfig: settings.footerConfig === null
      ? null
      : footerConfigSchema.parse(settings.footerConfig),
  };
}

export class PrismaStoreSettingsRepository implements StoreSettingsRepository {
  constructor(private readonly client = db) {}

  async find(): Promise<StoreSettings | null> {
    const settings = await this.client.storeSettings.findUnique({
      where: { id: DEFAULT_ID },
      select: settingsSelect,
    });
    return settings ? mapSettings(settings) : null;
  }

  async save(input: StoreSettingsUpdate): Promise<StoreSettings> {
    const { footerConfig, ...settingsInput } = input;
    const data = footerConfig
      ? { ...settingsInput, footerConfig: footerConfigToJson(footerConfig) }
      : settingsInput;
    const settings = await this.client.storeSettings.upsert({
      where: { id: DEFAULT_ID },
      create: { id: DEFAULT_ID, ...data },
      update: data,
      select: settingsSelect,
    });
    return mapSettings(settings);
  }

  countProducts(): Promise<number> {
    return this.client.product.count({ where: { archivedAt: null } });
  }

  async completeSetup(at: Date): Promise<void> {
    await this.client.storeSettings.update({
      where: { id: DEFAULT_ID },
      data: { setupCompletedAt: at },
    });
  }
}
