import { createPermissionResolver } from "./application/permission.resolver";
import { createRbacService } from "./application/rbac.service";
import { PrismaRbacRepository } from "./infrastructure/prisma-rbac.repository";

export const rbacRepository = new PrismaRbacRepository();
export const permissionResolver = createPermissionResolver(rbacRepository);
export const rbacService = createRbacService(rbacRepository, permissionResolver);
