import { db } from "../../../db/client";
import type {
  StoreSettings,
  StoreSettingsUpdate,
} from "../domain/store-settings.entity";
import type { StoreSettingsRepository } from "../domain/store-settings.repository";

const DEFAULT_ID = "default";

export class PrismaStoreSettingsRepository implements StoreSettingsRepository {
  constructor(private readonly client = db) {}

  find(): Promise<StoreSettings | null> {
    return this.client.storeSettings.findUnique({
      where: { id: DEFAULT_ID },
      select: {
        baseCurrency: true,
        storeName: true,
        contactPhone: true,
        contactEmail: true,
        businessAddress: true,
        deliveryInstructions: true,
        paymentInstructions: true,
        setupCompletedAt: true,
      },
    });
  }

  save(input: StoreSettingsUpdate): Promise<StoreSettings> {
    return this.client.storeSettings.upsert({
      where: { id: DEFAULT_ID },
      create: { id: DEFAULT_ID, ...input },
      update: input,
      select: {
        baseCurrency: true,
        storeName: true,
        contactPhone: true,
        contactEmail: true,
        businessAddress: true,
        deliveryInstructions: true,
        paymentInstructions: true,
        setupCompletedAt: true,
      },
    });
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
