import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import {
  createAdminSitePage,
  deleteAdminSitePage,
  fetchAdminSitePages,
  fetchPublishedSitePage,
  updateAdminSitePage,
} from "../infrastructure/site-content.api";

export function useAdminSitePages() {
  return useQuery({
    queryKey: [api.admin.sitePages.list.path],
    queryFn: fetchAdminSitePages,
  });
}

export function usePublishedSitePage(slug: string, locale: "uz" | "ru" | "en") {
  return useQuery({
    queryKey: [api.pages.get.path, slug, locale],
    queryFn: () => fetchPublishedSitePage(slug, locale),
  });
}

export function useSaveAdminSitePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: Parameters<typeof createAdminSitePage>[0] }) =>
      id === undefined ? createAdminSitePage(input) : updateAdminSitePage(id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [api.admin.sitePages.list.path] });
    },
  });
}

export function useDeleteAdminSitePage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAdminSitePage,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [api.admin.sitePages.list.path] });
    },
  });
}
