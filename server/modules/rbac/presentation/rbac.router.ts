import { Router, type RequestHandler } from "express";
import {
  adminRoleSchema,
  roleParamSchema,
  rolePermissionsUpdateSchema,
  type AdminRole,
  type RolePermissionsResponse,
} from "../../../../lib/api-zod/src";
import { requirePermission } from "../../../middleware/rbac";
import { getValidatedRequest, validateRequest } from "../../../middleware/validate-request";
import { adminLimiter } from "../../../middleware/rateLimiter";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { RbacService } from "../application/rbac.service";

export type RbacPermissionGuard = (permission: string) => RequestHandler;

export function createRbacRouter(
  service: RbacService,
  authorizePermission: RbacPermissionGuard = requirePermission,
) {
  const router = Router();
  router.use(adminLimiter);

  router.get(
    "/roles",
    authorizePermission("role.manage"),
    (_req, res) => res.json(adminRoleSchema.options),
  );

  router.get(
    "/permissions",
    authorizePermission("role.manage"),
    asyncHandler(async (_req, res) => {
      res.json(await service.listPermissions());
    }),
  );

  router.get(
    "/roles/:role/permissions",
    authorizePermission("role.manage"),
    validateRequest("params", roleParamSchema),
    asyncHandler(async (_req, res) => {
      const { role } = getValidatedRequest<{ role: AdminRole }>(res, "params");
      const result: RolePermissionsResponse = await service.getRolePermissions(role);
      res.json(result);
    }),
  );

  router.put(
    "/roles/:role/permissions",
    authorizePermission("role.manage"),
    validateRequest("params", roleParamSchema),
    validateRequest("body", rolePermissionsUpdateSchema),
    asyncHandler(async (_req, res) => {
      const { role } = getValidatedRequest<{ role: AdminRole }>(res, "params");
      const { permissions } = getValidatedRequest<{ permissions: string[] }>(res, "body");
      res.json(await service.setRolePermissions(role, permissions));
    }),
  );

  return router;
}
