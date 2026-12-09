import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import {
  completeAdminStoreSetup,
  fetchAdminStoreSettings,
  fetchPublicStoreSettings,
  updateAdminStoreSettings,
} from "../infrastructure/store-settings.api";

export function usePublicStoreSettings() {
  return useQuery({
    queryKey: [api.products.store.settings.path],
    queryFn: fetchPublicStoreSettings,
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
