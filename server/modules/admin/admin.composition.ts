import { recordAuditEvent } from "../audit/audit.composition";
import { createAdminService } from "./application/admin.service";
import { PrismaAdminRepository } from "./infrastructure/prisma-admin.repository";
import { PrismaAdminStaffRepository } from "./infrastructure/prisma-admin-staff.repository";
import { createAdminRouter } from "./presentation/admin.router";
import { BcryptPasswordHasher } from "../identity/infrastructure/bcrypt-password.hasher";
import { productMediaStorage } from "../product-media/product-media.composition";
import { storeSettingsService } from "../store-settings/composition";

export const adminService = createAdminService({
  repository: new PrismaAdminRepository(),
  staffRepository: new PrismaAdminStaffRepository(),
  passwordHasher: new BcryptPasswordHasher(),
  audit: recordAuditEvent,
  productMedia: productMediaStorage,
  getBaseCurrency: async () => (await storeSettingsService.getPublic()).baseCurrency,
});

export const adminRouter = createAdminRouter(adminService);

export default adminRouter;
