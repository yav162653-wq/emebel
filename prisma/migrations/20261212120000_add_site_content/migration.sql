ALTER TABLE "store_settings"
ADD COLUMN "footerConfig" JSONB;

ALTER TABLE "products"
ALTER COLUMN "material" SET DEFAULT '',
ALTER COLUMN "warranty" SET DEFAULT '',
ALTER COLUMN "origin" SET DEFAULT '',
ALTER COLUMN "assembly" SET DEFAULT '';

CREATE TABLE "site_pages" (
  "id" SERIAL NOT NULL,
  "slug" VARCHAR(96) NOT NULL,
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "site_pages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "site_pages_slug_key"
ON "site_pages"("slug");

CREATE TABLE "site_page_translations" (
  "id" SERIAL NOT NULL,
  "pageId" INTEGER NOT NULL,
  "locale" VARCHAR(2) NOT NULL,
  "title" VARCHAR(200) NOT NULL DEFAULT '',
  "content" TEXT NOT NULL DEFAULT '',
  "imageUrl" TEXT,
  "seoTitle" VARCHAR(200),
  "seoDescription" VARCHAR(300),
  CONSTRAINT "site_page_translations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "site_page_translations_pageId_fkey"
    FOREIGN KEY ("pageId") REFERENCES "site_pages"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "site_page_translations_pageId_locale_key"
ON "site_page_translations"("pageId", "locale");

CREATE INDEX "site_page_translations_locale_idx"
ON "site_page_translations"("locale");
