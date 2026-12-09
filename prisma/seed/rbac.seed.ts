import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import type { AdminRole, Permission } from "../../lib/api-zod/src";

export const DEFAULT_PERMISSION_DEFINITIONS: ReadonlyArray<{
  code: Permission;
  description: string;
}> = [
  { code: "staff.manage", description: "Manage staff accounts" },
  { code: "role.manage", description: "Manage role permission assignments" },
  { code: "product.read", description: "View products" },
  { code: "product.write", description: "Create and update products" },
  { code: "inventory.read", description: "View inventory" },
  { code: "inventory.write", description: "Update inventory" },
  { code: "order.read", description: "View orders" },
  { code: "order.write", description: "Create and update orders" },
  { code: "order.update_status", description: "Update order status" },
  { code: "customer.read", description: "View customers" },
  { code: "customer.write", description: "Update customer records" },
  { code: "stats.read", description: "View dashboard statistics" },
  { code: "promo.*", description: "Manage promotions" },
  { code: "category.*", description: "Manage product categories" },
  { code: "finance.read", description: "View financial reports" },
  { code: "finance.write", description: "Update financial records" },
  { code: "store.settings.manage", description: "Manage public store setup and settings" },
];

export const DEFAULT_ROLE_PERMISSION_CODES: Readonly<Record<AdminRole, readonly Permission[]>> = {
  admin: DEFAULT_PERMISSION_DEFINITIONS.map(({ code }) => code),
  manager: [
    "product.read", "product.write",
    "inventory.read", "inventory.write",
    "order.read", "order.write", "order.update_status",
    "customer.read", "customer.write",
    "stats.read", "promo.*", "category.*",
  ],
  operator: [
    "product.read", "inventory.read", "order.read", "order.update_status", "customer.read",
  ],
  warehouse: ["product.read", "inventory.read", "inventory.write"],
  accountant: [
    "product.read", "inventory.read", "order.read", "customer.read", "stats.read", "finance.read",
  ],
};

interface RbacSeedStore {
  permission: {
    upsert(args: {
      where: { code: string };
      create: { code: string; description: string };
      update: { description: string };
    }): Promise<{ id: number }>;
  };
  rolePermission: {
    count(args: { where: { role: AdminRole } }): Promise<number>;
    createMany(args: {
      data: Array<{ role: AdminRole; permissionId: number }>;
      skipDuplicates: boolean;
    }): Promise<{ count: number }>;
  };
}

export async function seedRbac(
  transaction: <T>(work: (store: RbacSeedStore) => Promise<T>) => Promise<T>,
): Promise<void> {
  await transaction(async (store) => {
    const permissionIds = new Map<string, number>();
    for (const permission of DEFAULT_PERMISSION_DEFINITIONS) {
      const saved = await store.permission.upsert({
        where: { code: permission.code },
        create: permission,
        update: { description: permission.description },
      });
      permissionIds.set(permission.code, saved.id);
    }

    for (const [role, codes] of Object.entries(DEFAULT_ROLE_PERMISSION_CODES) as Array<
      [AdminRole, readonly Permission[]]
    >) {
      if (await store.rolePermission.count({ where: { role } }) > 0) continue;
      await store.rolePermission.createMany({
        data: codes.map((code) => {
          const permissionId = permissionIds.get(code);
          if (permissionId === undefined) throw new Error(`Seed permission missing: ${code}`);
          return { role, permissionId };
        }),
        skipDuplicates: true,
      });
    }
  });
}

async function runSeed() {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is required to seed RBAC permissions");

  const pool = new Pool({ connectionString });
  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool, { disposeExternalPool: true }),
  });

  try {
    await seedRbac((work) => prisma.$transaction((tx) => work(tx)));
  } finally {
    await prisma.$disconnect();
  }
}

const invokedPath = process.argv[1];
if (invokedPath && import.meta.url === pathToFileURL(resolve(invokedPath)).href) {
  runSeed().catch((error: unknown) => {
    console.error("RBAC permission seed failed", error);
    process.exitCode = 1;
  });
}
