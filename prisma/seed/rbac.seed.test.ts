import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_PERMISSION_DEFINITIONS,
  DEFAULT_ROLE_PERMISSION_CODES,
  seedRbac,
} from "./rbac.seed";

test("RBAC seed is repeatable and inserts the documented matrix without resetting custom grants", async () => {
  const permissions = new Map<string, { id: number; description: string }>();
  const grants = new Map<string, Set<number>>();
  let nextId = 1;

  const transaction = async <T>(work: (store: {
    permission: {
      upsert(input: {
        where: { code: string };
        create: { code: string; description: string };
        update: { description: string };
      }): Promise<{ id: number }>;
    };
    rolePermission: {
      count(input: { where: { role: string } }): Promise<number>;
      createMany(input: {
        data: Array<{ role: string; permissionId: number }>;
        skipDuplicates: boolean;
      }): Promise<{ count: number }>;
    };
  }) => Promise<T>): Promise<T> => {
    const store = {
      permission: {
        async upsert(input: {
          where: { code: string };
          create: { code: string; description: string };
          update: { description: string };
        }) {
          const current = permissions.get(input.where.code);
          if (current) {
            current.description = input.update.description;
            return { id: current.id };
          }
          const created = { id: nextId++, description: input.create.description };
          permissions.set(input.create.code, created);
          return { id: created.id };
        },
      },
      rolePermission: {
        async count(input: { where: { role: string } }) {
          return grants.get(input.where.role)?.size ?? 0;
        },
        async createMany(input: {
          data: Array<{ role: string; permissionId: number }>;
          skipDuplicates: boolean;
        }) {
          let count = 0;
          for (const assignment of input.data) {
            const roleGrants = grants.get(assignment.role) ?? new Set<number>();
            if (!roleGrants.has(assignment.permissionId)) count += 1;
            roleGrants.add(assignment.permissionId);
            grants.set(assignment.role, roleGrants);
          }
          return { count };
        },
      },
    };
    return work(store);
  };

  await seedRbac(transaction);
  const managerProductWriteId = permissions.get("product.write")?.id;
  assert.ok(managerProductWriteId);
  assert.equal(permissions.size, DEFAULT_PERMISSION_DEFINITIONS.length);
  for (const [role, codes] of Object.entries(DEFAULT_ROLE_PERMISSION_CODES)) {
    const actual = [...(grants.get(role) ?? [])]
      .map((id) => [...permissions.entries()].find(([, permission]) => permission.id === id)?.[0])
      .filter((code): code is string => Boolean(code))
      .sort();
    assert.deepEqual(actual, [...codes].sort(), `seeded assignments for ${role}`);
  }

  grants.get("manager")?.delete(managerProductWriteId);
  await seedRbac(transaction);
  assert.equal(grants.get("manager")?.has(managerProductWriteId), false);
});
