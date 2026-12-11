ALTER TABLE "products"
ADD COLUMN "materials" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "products"
SET "materials" = CASE
  WHEN btrim("material") = '' THEN ARRAY[]::TEXT[]
  ELSE ARRAY["material"]::TEXT[]
END;

CREATE TABLE "product_images" (
  "id" SERIAL NOT NULL,
  "productId" INTEGER NOT NULL,
  "storageKey" TEXT,
  "sourceUrl" TEXT,
  "altText" TEXT NOT NULL DEFAULT '',
  "position" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_images_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_images_source_check" CHECK (
    ("storageKey" IS NOT NULL AND "sourceUrl" IS NULL)
    OR ("storageKey" IS NULL AND "sourceUrl" IS NOT NULL)
  ),
  CONSTRAINT "product_images_position_check" CHECK ("position" >= 0),
  CONSTRAINT "product_images_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "product_images_storageKey_key"
ON "product_images"("storageKey");

CREATE UNIQUE INDEX "product_images_productId_position_key"
ON "product_images"("productId", "position");

CREATE INDEX "product_images_productId_id_idx"
ON "product_images"("productId", "id");

INSERT INTO "product_images" ("productId", "sourceUrl", "altText", "position")
SELECT "id", "image", "name", 0
FROM "products"
WHERE "image" <> '';

CREATE TABLE "product_image_cleanup" (
  "id" SERIAL NOT NULL,
  "productId" INTEGER NOT NULL,
  "uploadId" INTEGER,
  "storageKey" TEXT NOT NULL,
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastErrorCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_image_cleanup_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_image_cleanup_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "product_image_cleanup_storageKey_key"
ON "product_image_cleanup"("storageKey");

CREATE UNIQUE INDEX "product_image_cleanup_uploadId_key"
ON "product_image_cleanup"("uploadId");

CREATE INDEX "product_image_cleanup_nextAttemptAt_id_idx"
ON "product_image_cleanup"("nextAttemptAt", "id");

CREATE TABLE "product_image_uploads" (
  "id" SERIAL NOT NULL,
  "productId" INTEGER NOT NULL,
  "storageKey" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "contentLength" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_image_uploads_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_image_uploads_contentLength_check" CHECK (
    "contentLength" > 0 AND "contentLength" <= 10485760
  ),
  CONSTRAINT "product_image_uploads_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "products"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "product_image_uploads_storageKey_key"
ON "product_image_uploads"("storageKey");

CREATE INDEX "product_image_uploads_productId_expiresAt_idx"
ON "product_image_uploads"("productId", "expiresAt");
