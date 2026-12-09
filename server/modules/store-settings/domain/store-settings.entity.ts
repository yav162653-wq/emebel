export interface StoreSettings {
  storeName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  deliveryInstructions: string | null;
  paymentInstructions: string | null;
  setupCompletedAt: Date | null;
}

export interface StoreSettingsFormData {
  storeName: string;
  contactPhone: string;
  contactEmail: string;
  businessAddress: string;
  deliveryInstructions: string;
  paymentInstructions: string;
}

export interface StoreSettingsUpdate {
  storeName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  deliveryInstructions: string | null;
  paymentInstructions: string | null;
}

export interface PublicStoreSettings {
  storeName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  deliveryInstructions: string | null;
  paymentInstructions: string | null;
}

export interface AdminStoreSettings extends StoreSettings {
  hasProducts: boolean;
}
