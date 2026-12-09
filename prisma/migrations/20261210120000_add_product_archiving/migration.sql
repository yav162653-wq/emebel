BEGIN;

ALTER TABLE "products" ADD COLUMN "archivedAt" TIMESTAMP(3);
CREATE INDEX "products_archivedAt_category_id_idx"
  ON "products"("archivedAt", "category", "id");

COMMIT;
