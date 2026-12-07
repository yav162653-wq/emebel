CREATE TYPE "Role" AS ENUM (
    'user',
    'admin',
    'manager',
    'operator',
    'warehouse',
    'accountant'
);

ALTER TABLE "users"
    ALTER COLUMN "role" DROP DEFAULT,
    ALTER COLUMN "role" TYPE "Role" USING ("role"::text::"Role"),
    ALTER COLUMN "role" SET DEFAULT 'user'::"Role",
    ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "attributes" JSONB;

CREATE TABLE "permissions" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "role_permissions" (
    "role" "Role" NOT NULL,
    "permissionId" INTEGER NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role", "permissionId"),
    CONSTRAINT "role_permissions_permissionId_fkey"
        FOREIGN KEY ("permissionId") REFERENCES "permissions"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "staff_audit_logs" (
    "id" SERIAL NOT NULL,
    "actorId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" INTEGER NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");
CREATE INDEX "role_permissions_permissionId_idx" ON "role_permissions"("permissionId");
CREATE INDEX "staff_audit_logs_actorId_createdAt_idx" ON "staff_audit_logs"("actorId", "createdAt");
CREATE INDEX "staff_audit_logs_targetId_createdAt_idx" ON "staff_audit_logs"("targetId", "createdAt");
