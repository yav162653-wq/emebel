import type { Prisma } from "@prisma/client";
import { db } from "../../../db/client";
import type { SitePageResponse, SitePageUpsert } from "../../../../lib/api-zod/src";
import type { SitePageRepository } from "../domain/site-page.repository";

const pageInclude = { translations: true } as const;
type PrismaSitePage = Prisma.SitePageGetPayload<{ include: typeof pageInclude }>;
const locales = ["uz", "ru", "en"] as const;

function mapTranslation(page: PrismaSitePage, locale: (typeof locales)[number]) {
  const translation = page.translations.find((item) => item.locale === locale);
  return {
    title: translation?.title ?? "",
    content: translation?.content ?? "",
    imageUrl: translation?.imageUrl ?? "",
    seoTitle: translation?.seoTitle ?? "",
    seoDescription: translation?.seoDescription ?? "",
  };
}

function mapPage(page: PrismaSitePage): SitePageResponse {
  return {
    id: page.id,
    slug: page.slug,
    publishedAt: page.publishedAt?.toISOString() ?? null,
    translations: {
      uz: mapTranslation(page, "uz"),
      ru: mapTranslation(page, "ru"),
      en: mapTranslation(page, "en"),
    },
  };
}

function createTranslations(input: SitePageUpsert) {
  return locales.map((locale) => ({
    locale,
    title: input.translations[locale].title,
    content: input.translations[locale].content,
    imageUrl: input.translations[locale].imageUrl || null,
    seoTitle: input.translations[locale].seoTitle || null,
    seoDescription: input.translations[locale].seoDescription || null,
  }));
}

export class PrismaSitePageRepository implements SitePageRepository {
  constructor(private readonly client = db) {}

  async list(): Promise<SitePageResponse[]> {
    const pages = await this.client.sitePage.findMany({
      include: pageInclude,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    });
    return pages.map(mapPage);
  }

  async findPublished(slug: string): Promise<SitePageResponse | null> {
    const page = await this.client.sitePage.findFirst({
      where: { slug, publishedAt: { not: null } },
      include: pageInclude,
    });
    return page ? mapPage(page) : null;
  }

  async create(input: SitePageUpsert, publishedAt: Date | null): Promise<SitePageResponse> {
    const page = await this.client.sitePage.create({
      data: {
        slug: input.slug,
        publishedAt,
        translations: { create: createTranslations(input) },
      },
      include: pageInclude,
    });
    return mapPage(page);
  }

  async update(
    id: number,
    input: SitePageUpsert,
    publishedAt: Date | null,
  ): Promise<SitePageResponse | null> {
    try {
      const page = await this.client.sitePage.update({
        where: { id },
        data: {
          slug: input.slug,
          publishedAt,
          translations: {
            upsert: createTranslations(input).map(({ locale, ...translation }) => ({
              where: { pageId_locale: { pageId: id, locale } },
              create: { locale, ...translation },
              update: translation,
            })),
          },
        },
        include: pageInclude,
      });
      return mapPage(page);
    } catch (error) {
      if (
        typeof error === "object"
        && error !== null
        && "code" in error
        && error.code === "P2025"
      ) return null;
      throw error;
    }
  }

  async delete(id: number): Promise<boolean> {
    const result = await this.client.sitePage.deleteMany({ where: { id } });
    return result.count > 0;
  }
}
