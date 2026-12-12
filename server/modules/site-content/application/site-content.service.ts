import type {
  PublicSitePageResponse,
  SitePageResponse,
  SitePageUpsert,
} from "../../../../lib/api-zod/src";
import { ConflictError, NotFoundError, ValidationError } from "../../../utils/errors";
import type { SitePageRepository } from "../domain/site-page.repository";

function isUniqueConstraint(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "P2002";
}

export interface SiteContentServiceDependencies {
  repository: SitePageRepository;
  allowedImageOrigins?: ReadonlySet<string>;
  now?: () => Date;
}

export function createSiteContentService({
  repository,
  allowedImageOrigins = new Set<string>(),
  now = () => new Date(),
}: SiteContentServiceDependencies) {
  function validateImageOrigins(input: SitePageUpsert) {
    for (const locale of ["uz", "ru", "en"] as const) {
      const imageUrl = input.translations[locale].imageUrl;
      if (imageUrl && !allowedImageOrigins.has(new URL(imageUrl).origin)) {
        throw new ValidationError("Page image origin is not allowed by the site media policy");
      }
    }
  }

  return {
    listPages(): Promise<SitePageResponse[]> {
      return repository.list();
    },

    async createPage(input: SitePageUpsert): Promise<SitePageResponse> {
      validateImageOrigins(input);
      try {
        return await repository.create(input, input.published ? now() : null);
      } catch (error) {
        if (isUniqueConstraint(error)) throw new ConflictError("Page slug is already in use");
        throw error;
      }
    },

    async updatePage(id: number, input: SitePageUpsert): Promise<SitePageResponse> {
      validateImageOrigins(input);
      try {
        const page = await repository.update(id, input, input.published ? now() : null);
        if (!page) throw new NotFoundError("Page");
        return page;
      } catch (error) {
        if (isUniqueConstraint(error)) throw new ConflictError("Page slug is already in use");
        throw error;
      }
    },

    async deletePage(id: number): Promise<void> {
      if (!await repository.delete(id)) throw new NotFoundError("Page");
    },

    async getPublishedPage(
      slug: string,
      locale: "uz" | "ru" | "en",
    ): Promise<PublicSitePageResponse> {
      const page = await repository.findPublished(slug);
      if (!page || !page.publishedAt) throw new NotFoundError("Page");

      const localized = page.translations[locale];
      const fallback = page.translations.en;
      const content = localized.title && localized.content ? localized : fallback;
      if (!content.title || !content.content) throw new NotFoundError("Page");

      return {
        slug: page.slug,
        locale: content === localized ? locale : "en",
        title: content.title,
        content: content.content,
        imageUrl: content.imageUrl || null,
        seoTitle: content.seoTitle || null,
        seoDescription: content.seoDescription || null,
      };
    },
  };
}

export type SiteContentService = ReturnType<typeof createSiteContentService>;
