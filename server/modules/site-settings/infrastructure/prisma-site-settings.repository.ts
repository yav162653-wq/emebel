import {
  siteSettingsLocaleSchema,
} from "../../../../lib/api-zod/src";
import { db } from "../../../db/client";
import { AppError } from "../../../utils/errors";
import type {
  SiteSettingsRecord,
  SiteSettingsRepository,
  SiteSettingsTenant,
} from "../domain/site-settings.repository";

const settingsSelect = {
  brand: true,
  contact: true,
  footer: true,
  theme: true,
  localeOverrides: true,
} as const;

export class PrismaSiteSettingsRepository implements SiteSettingsRepository {
  constructor(private readonly client = db) {}

  async findTenantByDomain(domain: string): Promise<SiteSettingsTenant | null> {
    const organization = await this.client.organization.findUnique({
      where: { domain },
      select: { id: true, baseLocale: true },
    });
    if (!organization) return null;

    const parsedLocale = siteSettingsLocaleSchema.safeParse(organization.baseLocale);
    if (!parsedLocale.success) {
      throw new AppError("Organization base locale is invalid", 500, "SITE_SETTINGS_INVALID");
    }

    return {
      id: organization.id,
      baseLocale: parsedLocale.data,
    };
  }

  async findSettings(organizationId: string): Promise<SiteSettingsRecord | null> {
    const settings = await this.client.siteSettings.findUnique({
      where: { organizationId },
      select: settingsSelect,
    });
    return settings;
  }
}
