import assert from "node:assert/strict";
import test from "node:test";
import type { SitePageResponse, SitePageUpsert } from "../../../../lib/api-zod/src";
import { NotFoundError, ValidationError } from "../../../utils/errors";
import {
  createSiteContentService,
  type SiteContentServiceDependencies,
} from "./site-content.service";

const page: SitePageResponse = {
  id: 1,
  slug: "shipping",
  publishedAt: "2026-12-12T12:00:00.000Z",
  translations: {
    uz: { title: "", content: "", imageUrl: "", seoTitle: "", seoDescription: "" },
    ru: { title: "", content: "", imageUrl: "", seoTitle: "", seoDescription: "" },
    en: {
      title: "Shipping",
      content: "Delivery information",
      imageUrl: "",
      seoTitle: "Shipping",
      seoDescription: "Delivery details",
    },
  },
};

function createService(
  overrides: Partial<SiteContentServiceDependencies["repository"]> = {},
) {
  const repository: SiteContentServiceDependencies["repository"] = {
    async list() { return [page]; },
    async findPublished() { return page; },
    async create(input, publishedAt) {
      return { ...page, slug: input.slug, publishedAt: publishedAt?.toISOString() ?? null };
    },
    async update() { return page; },
    async delete() { return true; },
    ...overrides,
  };
  return createSiteContentService({ repository, now: () => new Date("2026-12-13T00:00:00.000Z") });
}

test("published page serves the requested locale and falls back to English content", async () => {
  const service = createService();
  assert.deepEqual(await service.getPublishedPage("shipping", "uz"), {
    slug: "shipping",
    locale: "en",
    title: "Shipping",
    content: "Delivery information",
    imageUrl: null,
    seoTitle: "Shipping",
    seoDescription: "Delivery details",
  });
});

test("unpublished pages are not exposed publicly", async () => {
  const service = createService({ async findPublished() { return null; } });
  await assert.rejects(
    service.getPublishedPage("draft", "en"),
    (error: unknown) => error instanceof NotFoundError,
  );
});

test("publishing records the publication time while drafts remain unpublished", async () => {
  const inputs: Array<{ input: SitePageUpsert; publishedAt: Date | null }> = [];
  const service = createService({
    async create(input, publishedAt) {
      inputs.push({ input, publishedAt });
      return page;
    },
  });
  const translations = page.translations;

  await service.createPage({ slug: "draft", translations, published: false });
  await service.createPage({ slug: "published", translations, published: true });

  assert.equal(inputs[0]?.publishedAt, null);
  assert.equal(inputs[1]?.publishedAt?.toISOString(), "2026-12-13T00:00:00.000Z");
});

test("page images must use an origin configured by the site's media policy", async () => {
  const service = createSiteContentService({
    repository: {
      async list() { return []; },
      async findPublished() { return null; },
      async create(input) { return { ...page, slug: input.slug }; },
      async update() { return null; },
      async delete() { return false; },
    },
    allowedImageOrigins: new Set(["https://media.example.test"]),
  });
  const input: SitePageUpsert = {
    slug: "shipping",
    published: false,
    translations: {
      ...page.translations,
      en: { ...page.translations.en, imageUrl: "https://blocked.example.test/image.jpg" },
    },
  };

  await assert.rejects(service.createPage(input), (error: unknown) =>
    error instanceof ValidationError,
  );
});
