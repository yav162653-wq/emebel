import { recordAuditEvent } from "../audit/audit.service";
import { createAdminService } from "./application/admin.service";
import { PrismaAdminRepository } from "./infrastructure/prisma-admin.repository";
import { createAdminRouter } from "./presentation/admin.router";

export const adminService = createAdminService({
  repository: new PrismaAdminRepository(),
  audit: recordAuditEvent,
});

export const adminRouter = createAdminRouter(adminService);

export default adminRouter;
