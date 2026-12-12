import {
  api,
  buildUrl,
  type PublicSitePageResponse,
  type SitePageResponse,
  type SitePageUpsert,
} from "@shared/routes";
import { apiFetchJson, apiRequest, apiRequestJson } from "@/api/http";

export function fetchAdminSitePages(): Promise<SitePageResponse[]> {
  return apiFetchJson(
    api.admin.sitePages.list.path,
    api.admin.sitePages.list.responses[200],
  );
}

export function createAdminSitePage(input: SitePageUpsert): Promise<SitePageResponse> {
  const parsed = api.admin.sitePages.create.input.parse(input);
  return apiRequestJson(
    api.admin.sitePages.create.method,
    api.admin.sitePages.create.path,
    parsed,
    api.admin.sitePages.create.responses[201],
  );
}

export function updateAdminSitePage(
  id: number,
  input: SitePageUpsert,
): Promise<SitePageResponse> {
  const parsed = api.admin.sitePages.update.input.parse(input);
  return apiRequestJson(
    api.admin.sitePages.update.method,
    buildUrl(api.admin.sitePages.update.path, { id }),
    parsed,
    api.admin.sitePages.update.responses[200],
  );
}

export async function deleteAdminSitePage(id: number): Promise<void> {
  await apiRequest(
    api.admin.sitePages.delete.method,
    buildUrl(api.admin.sitePages.delete.path, { id }),
  );
}

export function fetchPublishedSitePage(
  slug: string,
  locale: "uz" | "ru" | "en",
): Promise<PublicSitePageResponse> {
  const path = buildUrl(api.pages.get.path, { slug: encodeURIComponent(slug) });
  return apiFetchJson(
    `${path}?locale=${encodeURIComponent(locale)}`,
    api.pages.get.responses[200],
  );
}
