import {
  siteSettingsResponseSchema,
  siteSettingsAdminResponseSchema,
  siteSettingsStoredDataSchema,
  type SiteSettingsLocale,
  type SiteSettingsAdminResponse,
  type SiteSettingsResponse,
  type SiteSettingsStoredData,
} from "../../../../lib/api-zod/src";
import { AppError, NotFoundError, ValidationError } from "../../../utils/errors";
import type {
  SiteSettingsRecord,
  SiteSettingsRepository,
} from "../domain/site-settings.repository";

export const SITE_SETTINGS_CACHE_TTL_SECONDS = 300;

export interface SiteSettingsCache {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

type SettingsOverride = NonNullable<SiteSettingsStoredData["localeOverrides"]["uz"]>;
type FooterOverride = SettingsOverride["footer"];

export interface SiteSettingsServiceDependencies {
  repository: SiteSettingsRepository;
  cache?: SiteSettingsCache;
  onCacheError: (operation: "read" | "write" | "delete" | "decode", error: unknown) => void;
}

function normalizeHost(hostHeader: string | undefined): string {
  const host = hostHeader?.trim();
  if (!host || /[\\/\s?#]/.test(host)) {
    throw new ValidationError("A valid Host header is required");
  }

  let url: URL;
  try {
    url = new URL(`http://${host}`);
  } catch {
    throw new ValidationError("A valid Host header is required");
  }

  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new ValidationError("A valid Host header is required");
  }

  const domain = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!domain) throw new ValidationError("A valid Host header is required");
  return domain;
}

function fallbackText(
  localized: string | null | undefined,
  base: string | null | undefined,
): string | null {
  if (typeof localized === "string" && localized.trim()) return localized;
  if (typeof base === "string" && base.trim()) return base;
  return null;
}

function resolveFooter(
  localized: FooterOverride,
  base: SiteSettingsStoredData["footer"],
): SiteSettingsResponse["footer"] {
  if (!localized && !base) return null;

  return {
    sections: {
      links: localized?.sections?.links ?? base?.sections.links ?? false,
      contact: localized?.sections?.contact ?? base?.sections.contact ?? false,
      social: localized?.sections?.social ?? base?.sections.social ?? false,
    },
    socialLinks: {
      instagram: fallbackText(localized?.socialLinks?.instagram, base?.socialLinks.instagram) ?? "",
      telegram: fallbackText(localized?.socialLinks?.telegram, base?.socialLinks.telegram) ?? "",
      facebook: fallbackText(localized?.socialLinks?.facebook, base?.socialLinks.facebook) ?? "",
    },
  };
}

function resolveSettings(
  locale: SiteSettingsLocale,
  baseLocale: SiteSettingsLocale,
  data: SiteSettingsStoredData,
): SiteSettingsResponse {
  const localized = data.localeOverrides[locale];
  const localizedBrand = localized?.brand;
  const localizedContact = localized?.contact;
  const localizedTheme = localized?.theme;

  return siteSettingsResponseSchema.parse({
    locale,
    baseLocale,
    brand: {
      name: fallbackText(localizedBrand?.name, data.brand.name),
      logoUrl: fallbackText(localizedBrand?.logoUrl, data.brand.logoUrl),
    },
    contact: {
      phone: fallbackText(localizedContact?.phone, data.contact.phone),
      email: fallbackText(localizedContact?.email, data.contact.email),
      address: fallbackText(localizedContact?.address, data.contact.address),
      deliveryInstructions: fallbackText(
        localizedContact?.deliveryInstructions,
        data.contact.deliveryInstructions,
      ),
      paymentInstructions: fallbackText(
        localizedContact?.paymentInstructions,
        data.contact.paymentInstructions,
      ),
    },
    footer: resolveFooter(localized?.footer, data.footer),
    theme: {
      primaryColor: localizedTheme?.primaryColor ?? data.theme.primaryColor ?? null,
      accentColor: localizedTheme?.accentColor ?? data.theme.accentColor ?? null,
      backgroundColor: localizedTheme?.backgroundColor ?? data.theme.backgroundColor ?? null,
      textColor: localizedTheme?.textColor ?? data.theme.textColor ?? null,
    },
    localeOverrides: data.localeOverrides,
  });
}

function readStoredData(record: SiteSettingsRecord) {
  const data = siteSettingsStoredDataSchema.safeParse(record);
  if (!data.success) {
    throw new AppError("Stored site settings are invalid", 500, "SITE_SETTINGS_INVALID");
  }
  return data.data;
}

export function createSiteSettingsService({
  repository,
  cache,
  onCacheError,
}: SiteSettingsServiceDependencies) {
  return {
    async getAdmin(
      hostHeader: string | undefined,
      userId: number,
    ): Promise<SiteSettingsAdminResponse> {
      const domain = normalizeHost(hostHeader);
      const tenant = await repository.findAdminTenantByDomain(domain, userId);
      if (!tenant) throw new NotFoundError("Site settings");

      const record = await repository.findSettings(tenant.id);
      return siteSettingsAdminResponseSchema.parse({
        baseLocale: tenant.baseLocale,
        settings: record ? readStoredData(record) : {},
      });
    },

    async saveAdmin(
      hostHeader: string | undefined,
      userId: number,
      input: SiteSettingsStoredData,
    ): Promise<SiteSettingsAdminResponse> {
      const domain = normalizeHost(hostHeader);
      const tenant = await repository.findAdminTenantByDomain(domain, userId);
      if (!tenant) throw new NotFoundError("Site settings");

      const settings = siteSettingsStoredDataSchema.parse(input);
      const record = await repository.upsertSettings(tenant.id, settings);

      if (cache) {
        for (const locale of ["uz", "ru", "en"] as const) {
          try {
            await cache.delete(`${encodeURIComponent(tenant.id)}:${locale}`);
          } catch (error) {
            onCacheError("delete", error);
          }
        }
      }

      return siteSettingsAdminResponseSchema.parse({
        baseLocale: tenant.baseLocale,
        settings: readStoredData(record),
      });
    },

    async getPublic(
      hostHeader: string | undefined,
      requestedLocale?: SiteSettingsLocale,
    ): Promise<SiteSettingsResponse> {
      const domain = normalizeHost(hostHeader);
      const tenant = await repository.findTenantByDomain(domain);
      if (!tenant) throw new NotFoundError("Site settings");

      const locale = requestedLocale ?? tenant.baseLocale;
      const cacheKey = `${encodeURIComponent(tenant.id)}:${locale}`;

      if (cache) {
        try {
          const cached = await cache.get(cacheKey);
          if (cached !== null) {
            try {
              return siteSettingsResponseSchema.parse(JSON.parse(cached));
            } catch (error) {
              onCacheError("decode", error);
            }
          }
        } catch (error) {
          onCacheError("read", error);
        }
      }

      const record = await repository.findSettings(tenant.id);
      if (!record) {
        throw new AppError("Site settings not found", 404, "SETTINGS_NOT_FOUND");
      }

      const data = readStoredData(record);
      const response = resolveSettings(locale, tenant.baseLocale, data);

      if (cache) {
        try {
          await cache.set(cacheKey, JSON.stringify(response), SITE_SETTINGS_CACHE_TTL_SECONDS);
        } catch (error) {
          onCacheError("write", error);
        }
      }

      return response;
    },
  };
}

export type SiteSettingsService = ReturnType<typeof createSiteSettingsService>;
