BEGIN;

ALTER TABLE "products" ADD COLUMN "currency" CHAR(3);
ALTER TABLE "orders" ADD COLUMN "currency" CHAR(3);
ALTER TABLE "order_items" ADD COLUMN "currency" CHAR(3);
ALTER TABLE "store_settings" ADD COLUMN "baseCurrency" CHAR(3) NOT NULL DEFAULT 'UZS';

UPDATE "products" SET "currency" = 'USD';
UPDATE "orders" SET "currency" = 'USD';
UPDATE "order_items" SET "currency" = 'USD';

ALTER TABLE "products"
  ALTER COLUMN "currency" SET DEFAULT 'UZS',
  ALTER COLUMN "currency" SET NOT NULL;
ALTER TABLE "orders"
  ALTER COLUMN "currency" SET DEFAULT 'UZS',
  ALTER COLUMN "currency" SET NOT NULL;
ALTER TABLE "order_items"
  ALTER COLUMN "currency" SET DEFAULT 'UZS',
  ALTER COLUMN "currency" SET NOT NULL;

COMMIT;
