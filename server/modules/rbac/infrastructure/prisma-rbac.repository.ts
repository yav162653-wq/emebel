import { db } from "../../../db/client";
import type { AdminRole, UserRole } from "../../../../lib/api-zod/src";
import type { RbacRepository } from "../domain/rbac.repository";

export class PrismaRbacRepository implements RbacRepository {
  async findPermissions() {
    return db.permission.findMany({
      select: { code: true, description: true },
      orderBy: { code: "asc" },
    });
  }

  async findPermissionsForRole(role: UserRole) {
    const assignments = await db.rolePermission.findMany({
      where: { role },
      select: { permission: { select: { code: true } } },
      orderBy: { permission: { code: "asc" } },
    });
    return assignments.map(({ permission }) => permission.code);
  }

  async replaceRolePermissions(role: AdminRole, permissionCodes: string[]) {
    await db.$transaction(async (tx) => {
      const permissions = await tx.permission.findMany({
        where: { code: { in: permissionCodes } },
        select: { id: true, code: true },
      });

      await tx.rolePermission.deleteMany({ where: { role } });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map(({ id }) => ({ role, permissionId: id })),
        });
      }
    });
  }
}
