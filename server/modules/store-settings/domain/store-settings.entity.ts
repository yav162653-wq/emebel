export interface StoreFooterConfig {
  sections: {
    links: boolean;
    contact: boolean;
    social: boolean;
  };
  socialLinks: {
    instagram: string;
    telegram: string;
    facebook: string;
  };
}

export interface StoreSettings {
  baseCurrency: string;
  storeName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  deliveryInstructions: string | null;
  paymentInstructions: string | null;
  footerConfig: StoreFooterConfig | null;
  setupCompletedAt: Date | null;
}

export interface StoreSettingsFormData {
  baseCurrency: string;
  storeName: string;
  contactPhone: string;
  contactEmail: string;
  businessAddress: string;
  deliveryInstructions: string;
  paymentInstructions: string;
  footerConfig?: StoreFooterConfig;
}

export interface StoreSettingsUpdate {
  baseCurrency: string;
  storeName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  deliveryInstructions: string | null;
  paymentInstructions: string | null;
  footerConfig?: StoreFooterConfig;
}

export interface PublicStoreSettings {
  baseCurrency: string;
  storeName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  businessAddress: string | null;
  deliveryInstructions: string | null;
  paymentInstructions: string | null;
  footerConfig: StoreFooterConfig | null;
}

export interface AdminStoreSettings extends StoreSettings {
  hasProducts: boolean;
}
