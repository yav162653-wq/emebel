import type { AdminRole } from "../../../../lib/api-zod/src";
import { NotFoundError } from "../../../utils/errors";
import type { PermissionResolver } from "./permission.resolver";
import type { RbacRepository } from "../domain/rbac.repository";

export function createRbacService(
  repository: RbacRepository,
  permissionResolver: PermissionResolver,
) {
  return {
    listPermissions() {
      return repository.findPermissions();
    },

    async getRolePermissions(role: AdminRole) {
      const permissions = await repository.findPermissionsForRole(role);
      return { role, permissions };
    },

    async setRolePermissions(role: AdminRole, permissionCodes: string[]) {
      const knownPermissions = new Set(
        (await repository.findPermissions()).map(({ code }) => code),
      );
      const unknownPermission = permissionCodes.find((code) => !knownPermissions.has(code));
      if (unknownPermission) throw new NotFoundError(`Permission ${unknownPermission}`);

      await repository.replaceRolePermissions(role, permissionCodes);
      permissionResolver.invalidate(role);
      return { role, permissions: [...permissionCodes].sort() };
    },
  };
}

export type RbacService = ReturnType<typeof createRbacService>;
