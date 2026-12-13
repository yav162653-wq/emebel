import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import {
  fetchAdminSiteSettings,
  updateAdminSiteSettings,
} from "../infrastructure/site-settings-admin.api";

export function useAdminSiteSettings() {
  return useQuery({
    queryKey: [api.admin.siteSettings.get.path],
    queryFn: fetchAdminSiteSettings,
  });
}

export function useSaveAdminSiteSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateAdminSiteSettings,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [api.admin.siteSettings.get.path] }),
        queryClient.invalidateQueries({ queryKey: [api.siteSettings.get.path] }),
      ]);
    },
  });
}
