BEGIN;

CREATE TABLE "store_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "storeName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "businessAddress" TEXT,
    "deliveryInstructions" TEXT,
    "paymentInstructions" TEXT,
    "setupCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "store_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "store_settings_singleton_check" CHECK ("id" = 'default')
);

INSERT INTO "permissions" ("code", "description")
VALUES ('store.settings.manage', 'Manage public store setup and settings')
ON CONFLICT ("code") DO UPDATE
SET "description" = EXCLUDED."description";

INSERT INTO "role_permissions" ("role", "permissionId")
SELECT 'admin', "id" FROM "permissions"
WHERE "code" = 'store.settings.manage'
ON CONFLICT ("role", "permissionId") DO NOTHING;

COMMIT;
