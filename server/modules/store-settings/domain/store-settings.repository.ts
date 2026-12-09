import type { StoreSettings, StoreSettingsUpdate } from "./store-settings.entity";

export interface StoreSettingsRepository {
  find(): Promise<StoreSettings | null>;
  save(input: StoreSettingsUpdate): Promise<StoreSettings>;
  countProducts(): Promise<number>;
  completeSetup(at: Date): Promise<void>;
}
