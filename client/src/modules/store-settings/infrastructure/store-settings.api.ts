import { api, type StoreSettingsUpdate } from "@shared/routes";
import { apiFetchJson, apiRequestJson } from "@/api/http";

export function fetchPublicStoreSettings() {
  return apiFetchJson(
    api.products.store.settings.path,
    api.products.store.settings.responses[200],
  );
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
