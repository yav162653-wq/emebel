import {
  api,
  type SiteSettingsAdminResponse,
  type SiteSettingsStoredData,
} from "@shared/routes";
import { apiFetchJson, apiRequestJson } from "@/api/http";

export function fetchAdminSiteSettings(): Promise<SiteSettingsAdminResponse> {
  return apiFetchJson(
    api.admin.siteSettings.get.path,
    api.admin.siteSettings.get.responses[200],
  );
}

export function updateAdminSiteSettings(
  input: SiteSettingsStoredData,
): Promise<SiteSettingsAdminResponse> {
  const parsed = api.admin.siteSettings.update.input.parse(input);
  return apiRequestJson(
    api.admin.siteSettings.update.method,
    api.admin.siteSettings.update.path,
    parsed,
    api.admin.siteSettings.update.responses[200],
  );
}
