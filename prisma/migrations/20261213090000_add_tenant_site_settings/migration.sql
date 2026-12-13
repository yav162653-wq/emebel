ALTER TABLE "organizations"
ADD COLUMN "domain" VARCHAR(253),
ADD COLUMN "baseLocale" VARCHAR(2) NOT NULL DEFAULT 'uz';

CREATE UNIQUE INDEX "organizations_domain_key"
ON "organizations"("domain");

ALTER TABLE "organizations"
ADD CONSTRAINT "organizations_baseLocale_check"
CHECK ("baseLocale" IN ('uz', 'ru', 'en'));

ALTER TABLE "organizations"
ADD CONSTRAINT "organizations_domain_lowercase_check"
CHECK ("domain" IS NULL OR "domain" = lower("domain"));

CREATE TABLE "site_settings" (
  "organizationId" TEXT NOT NULL,
  "brand" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "contact" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "footer" JSONB,
  "theme" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "localeOverrides" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "site_settings_pkey" PRIMARY KEY ("organizationId"),
  CONSTRAINT "site_settings_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
