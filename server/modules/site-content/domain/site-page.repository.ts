import type { SitePageResponse, SitePageUpsert } from "../../../../lib/api-zod/src";

export interface SitePageRepository {
  list(): Promise<SitePageResponse[]>;
  findPublished(slug: string): Promise<SitePageResponse | null>;
  create(input: SitePageUpsert, publishedAt: Date | null): Promise<SitePageResponse>;
  update(id: number, input: SitePageUpsert, publishedAt: Date | null): Promise<SitePageResponse | null>;
  delete(id: number): Promise<boolean>;
}
