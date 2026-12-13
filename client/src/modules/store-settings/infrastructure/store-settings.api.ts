import {
  api,
  type PublicStoreSettingsResponse,
  type SiteSettingsLocale,
  type SiteSettingsResponse,
  type StoreSettingsUpdate,
} from "@shared/routes";
import { ApiResponseError, apiFetchJson, apiRequestJson } from "@/api/http";

export type PublicSiteSettings = SiteSettingsResponse & {
  source: "new" | "legacy" | "fallback";
};

export function fetchPublicStoreSettings() {
  return apiFetchJson(
    api.products.store.settings.path,
    api.products.store.settings.responses[200],
  );
}

function fromLegacySettings(
  settings: PublicStoreSettingsResponse,
  locale: SiteSettingsLocale | undefined,
): PublicSiteSettings {
  const resolvedLocale = locale ?? "uz";
  return {
    source: "legacy",
    locale: resolvedLocale,
    baseLocale: resolvedLocale,
    brand: { name: settings.storeName, logoUrl: null },
    contact: {
      phone: settings.contactPhone,
      email: settings.contactEmail,
      address: settings.businessAddress,
      deliveryInstructions: settings.deliveryInstructions,
      paymentInstructions: settings.paymentInstructions,
    },
    footer: settings.footerConfig,
    theme: {
      primaryColor: null,
      accentColor: null,
      backgroundColor: null,
      textColor: null,
    },
    localeOverrides: {},
  };
}

function emptySiteSettings(locale: SiteSettingsLocale | undefined): PublicSiteSettings {
  const resolvedLocale = locale ?? "uz";
  return {
    source: "fallback",
    locale: resolvedLocale,
    baseLocale: resolvedLocale,
    brand: { name: null, logoUrl: null },
    contact: {
      phone: null,
      email: null,
      address: null,
      deliveryInstructions: null,
      paymentInstructions: null,
    },
    footer: null,
    theme: {
      primaryColor: null,
      accentColor: null,
      backgroundColor: null,
      textColor: null,
    },
    localeOverrides: {},
  };
}

export async function fetchPublicSiteSettings(
  locale: SiteSettingsLocale | undefined,
): Promise<PublicSiteSettings> {
  let settings: SiteSettingsResponse;
  try {
    const query = api.siteSettings.get.query.parse(locale ? { locale } : {});
    const searchParams = new URLSearchParams();
    if (query.locale) searchParams.set("locale", query.locale);
    const queryString = searchParams.toString();
    const url = queryString
      ? `${api.siteSettings.get.path}?${queryString}`
      : api.siteSettings.get.path;
    settings = await apiFetchJson(
      url,
      api.siteSettings.get.responses[200],
    );
  } catch (error) {
    if (
      !(error instanceof ApiResponseError)
      || error.status !== 404
      || error.code !== "SETTINGS_NOT_FOUND"
    ) {
      throw error;
    }

    try {
      const legacySettings = await fetchPublicStoreSettings();
      return fromLegacySettings(legacySettings, locale);
    } catch {
      return emptySiteSettings(locale);
    }
  }

  return { ...settings, source: "new" };
}

export function fetchAdminStoreSettings() {
  return apiFetchJson(
    api.admin.storeSettings.path,
    api.admin.storeSettings.responses[200],
  );
}

export function updateAdminStoreSettings(input: StoreSettingsUpdate) {
  const parsed = api.admin.updateStoreSettings.input.parse(input);
  return apiRequestJson(
    api.admin.updateStoreSettings.method,
    api.admin.updateStoreSettings.path,
    parsed,
    api.admin.updateStoreSettings.responses[200],
  );
}

export function completeAdminStoreSetup() {
  return apiFetchJson(
    api.admin.completeStoreSetup.path,
    api.admin.completeStoreSetup.responses[200],
    { method: api.admin.completeStoreSetup.method },
  );
}
