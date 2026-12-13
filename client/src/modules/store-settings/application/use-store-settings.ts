import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api, siteSettingsLocaleSchema, type SiteSettingsLocale } from "@shared/routes";
import {
  completeAdminStoreSetup,
  fetchAdminStoreSettings,
  fetchPublicSiteSettings,
  updateAdminStoreSettings,
} from "../infrastructure/store-settings.api";

function selectedSiteSettingsLocale(language: string | undefined): SiteSettingsLocale | undefined {
  const selected = language?.split("-")[0]?.toLowerCase();
  const parsed = siteSettingsLocaleSchema.safeParse(selected);
  return parsed.success ? parsed.data : undefined;
}

export function useSiteSettings() {
  const { i18n } = useTranslation();
  const locale = selectedSiteSettingsLocale(i18n.resolvedLanguage ?? i18n.language);
  return useQuery({
    queryKey: [api.siteSettings.get.path, locale ?? "base"],
    queryFn: () => fetchPublicSiteSettings(locale),
    staleTime: 300_000,
  });
}

export function useAdminStoreSettings(enabled = true) {
  return useQuery({
    queryKey: [api.admin.storeSettings.path],
    queryFn: fetchAdminStoreSettings,
    enabled,
  });
}

export function useSaveAdminStoreSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateAdminStoreSettings,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [api.admin.storeSettings.path] }),
        queryClient.invalidateQueries({ queryKey: [api.products.store.settings.path] }),
        queryClient.invalidateQueries({ queryKey: [api.siteSettings.get.path] }),
      ]);
    },
  });
}

export function useCompleteAdminStoreSetup() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: completeAdminStoreSetup,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [api.admin.storeSettings.path] });
    },
  });
}
