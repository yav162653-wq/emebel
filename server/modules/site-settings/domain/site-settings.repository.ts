import type { SiteSettingsLocale } from "../../../../lib/api-zod/src";

export interface SiteSettingsTenant {
  id: string;
  baseLocale: SiteSettingsLocale;
}

export interface SiteSettingsRecord {
  brand: unknown;
  contact: unknown;
  footer: unknown;
  theme: unknown;
  localeOverrides: unknown;
}

export interface SiteSettingsRepository {
  findTenantByDomain(domain: string): Promise<SiteSettingsTenant | null>;
  findSettings(organizationId: string): Promise<SiteSettingsRecord | null>;
}
