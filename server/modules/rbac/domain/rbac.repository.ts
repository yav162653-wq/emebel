import type { AdminRole, PermissionResponse, UserRole } from "../../../../lib/api-zod/src";

export interface RbacRepository {
  findPermissions(): Promise<PermissionResponse[]>;
  findPermissionsForRole(role: UserRole): Promise<string[]>;
  replaceRolePermissions(role: AdminRole, permissionCodes: string[]): Promise<void>;
}
