import { randomUUID } from "node:crypto";
import {
  orderStatusSchema,
  type AdminProductImageUpload,
} from "../../../../lib/api-zod/src";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../utils/errors";
import type { ProductMediaStorage } from "../../product-media/domain/product-media.entity";
import { getFinalProductImageKey } from "../../product-media/domain/product-media.entity";
import type { PasswordHasher } from "../../../../packages/platform/src";
import type { AdminRepository } from "../domain/admin.repository";
import type { StaffRepository } from "../domain/staff.repository";
import type { AdminStaff, StaffMutationContext } from "../domain/staff.entity";
import { LastActiveAdminError } from "../domain/staff.errors";
import type {
  AdminMutationContext,
  AdminAuditPort,
  CreateAdminProduct,
  CustomerListQueryDto,
} from "./admin.dto";
import type {
  AdminOrderListCriteria,
  ProductUpdate,
} from "../domain/admin.entity";
import type {
  AdminListQuery,
  AdminOrderListQuery,
  AdminRole,
  AdminStaffCreate,
} from "../../../../lib/api-zod/src";

export const ORDER_STATUSES = orderStatusSchema.options;

export interface AdminServiceDependencies {
  repository: AdminRepository;
  staffRepository: StaffRepository;
  passwordHasher: PasswordHasher;
  audit: AdminAuditPort;
  productMedia?: ProductMediaStorage;
  getBaseCurrency?: () => Promise<string>;
}

function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}

function serializeStaff(staff: AdminStaff) {
  return { ...staff, createdAt: staff.createdAt.toISOString() };
}

function imageExtension(contentType: AdminProductImageUpload["contentType"]): string {
  switch (contentType) {
    case "image/jpeg": return "jpg";
    case "image/png": return "png";
    case "image/webp": return "webp";
    case "image/avif": return "avif";
  }
}

export function createAdminService({
  repository,
  staffRepository,
  passwordHasher,
  audit,
  productMedia,
  getBaseCurrency = async () => "UZS",
}: AdminServiceDependencies) {
  return {
    getStats() {
      return repository.getStats();
    },

    getInventory() {
      return repository.getInventory();
    },

    async getLowStock(threshold = 5) {
      const items = await repository.getLowStock(threshold);
      return items.map((item) => ({ ...item, threshold }));
    },

    getOutOfStock() {
      return repository.getOutOfStock();
    },

    getUsers(query: AdminListQuery) {
      return repository.getUsers(query);
    },

    async getStaff() {
      return (await staffRepository.findStaff()).map(serializeStaff);
    },

    async createStaff(input: AdminStaffCreate, context: StaffMutationContext) {
      const passwordHash = await passwordHasher.hash(input.password);
      try {
        const staff = await staffRepository.createStaff(
          {
            username: input.username,
            email: input.email,
            name: input.name,
            role: input.role,
            passwordHash,
          },
          context,
        );
        return serializeStaff(staff);
      } catch (error) {
        if (prismaErrorCode(error) === "P2002") {
          throw new ConflictError("Username or email is already in use");
        }
        throw error;
      }
    },

    async updateStaffRole(
      id: number,
      role: AdminRole,
      context: StaffMutationContext,
    ) {
      if (id === context.actorId) {
        throw new ForbiddenError("You cannot change your own role");
      }
      try {
        const staff = await staffRepository.updateStaffRole(id, role, context);
        if (!staff) throw new NotFoundError("Staff member");
        return serializeStaff(staff);
      } catch (error) {
        if (error instanceof LastActiveAdminError) {
          throw new ValidationError(error.message);
        }
        if (prismaErrorCode(error) === "P2034") {
          throw new ConflictError("Staff changed concurrently; retry the operation");
        }
        throw error;
      }
    },

    async deactivateStaff(id: number, context: StaffMutationContext) {
      if (id === context.actorId) {
        throw new ForbiddenError("You cannot deactivate your own account");
      }
      try {
        const staff = await staffRepository.deactivateStaff(id, context);
        if (!staff) throw new NotFoundError("Staff member");
        return serializeStaff(staff);
      } catch (error) {
        if (error instanceof LastActiveAdminError) {
          throw new ValidationError(error.message);
        }
        if (prismaErrorCode(error) === "P2034") {
          throw new ConflictError("Staff changed concurrently; retry the operation");
        }
        throw error;
      }
    },

    async getCustomers(query: CustomerListQueryDto) {
      const [customers, total] = await Promise.all([
        repository.findCustomers(query),
        repository.countCustomers(query),
      ]);
      return {
        customers: customers.map(({ createdAt, ...customer }) => ({
          ...customer,
          createdAt: createdAt.toISOString(),
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    },

    async getCustomerById(id: number) {
      const customer = await repository.findCustomerById(id);
      if (!customer) throw new NotFoundError("Customer");
      return { ...customer, createdAt: customer.createdAt.toISOString() };
    },

    async getCustomerOrders(id: number) {
      const customer = await repository.findCustomerById(id);
      if (!customer) throw new NotFoundError("Customer");
      const orders = await repository.findCustomerOrders(id);
      return orders.map(({ createdAt, ...order }) => ({
        ...order,
        createdAt: createdAt.toISOString(),
      }));
    },

    async createProduct(
      data: CreateAdminProduct,
      context: AdminMutationContext,
    ) {
      const { price, currency: requestedCurrency, ...productData } = data;
      const currency = requestedCurrency ?? await getBaseCurrency();
      const product = await repository.createProduct({
        ...productData,
        currency,
        price,
      });
      audit({
        event: "admin.product.created",
        ...context,
        productId: product.id,
      });
      return product;
    },

    async updateProduct(
      id: number,
      data: ProductUpdate,
      context: AdminMutationContext,
    ) {
      const uploadIds = data.images?.flatMap((image) =>
        "uploadId" in image ? [image.uploadId] : [],
      ) ?? [];
      if (uploadIds.length > 0) {
        if (!productMedia) {
          throw new AppError("Product image storage is not configured", 503, "PRODUCT_MEDIA_UNAVAILABLE");
        }
        const uploads = await repository.findProductImageUploads(id, uploadIds);
        const now = new Date();
        if (uploads.length !== uploadIds.length || uploads.some((upload) =>
          upload.consumedAt !== null || upload.expiresAt <= now,
        )) {
          throw new ValidationError("One or more product image uploads are missing or expired");
        }
        for (const upload of uploads) {
          await productMedia.verifyUpload({
            storageKey: upload.storageKey,
            contentType: upload.contentType,
            contentLength: upload.contentLength,
          });
          await productMedia.promoteUpload({
            sourceKey: upload.storageKey,
            destinationKey: getFinalProductImageKey(upload.storageKey),
            contentType: upload.contentType,
          });
        }
      }

      const result = await repository.updateProduct(id, data);
      if (!result) throw new NotFoundError("Product");
      audit({
        event: "admin.product.updated",
        ...context,
        productId: id,
        changedFields: Object.keys(result.changes),
        changes: result.changes,
      });
      return result.product;
    },

    async createProductImageUpload(
      id: number,
      data: AdminProductImageUpload,
      context: AdminMutationContext,
    ) {
      if (!productMedia) {
        throw new AppError("Product image storage is not configured", 503, "PRODUCT_MEDIA_UNAVAILABLE");
      }
      const storageKey = `uploads/${id}/${randomUUID()}.${imageExtension(data.contentType)}`;
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      const upload = await repository.createProductImageUpload({
        productId: id,
        storageKey,
        contentType: data.contentType,
        contentLength: data.contentLength,
        expiresAt,
      });
      if (!upload) throw new NotFoundError("Product");
      const policy = await productMedia.createUploadPolicy({
        storageKey: upload.storageKey,
        contentType: upload.contentType,
        contentLength: upload.contentLength,
      });
      audit({
        event: "admin.product.image.upload.started",
        ...context,
        productId: id,
        uploadId: upload.id,
        contentType: upload.contentType,
        contentLength: upload.contentLength,
      });
      return { ...policy, uploadId: upload.id };
    },

    async archiveProduct(id: number, context: AdminMutationContext) {
      const archived = await repository.archiveProduct(id);
      if (!archived) throw new NotFoundError("Product");
      audit({
        event: "admin.product.archived",
        ...context,
        productId: id,
      });
    },

    getAllOrders(query: AdminOrderListQuery) {
      const { page, pageSize, status, search } = query;
      const orderIdMatch = search?.match(/^(?:SP-)?0*(\d+)$/i);
      const orderId = orderIdMatch ? Number(orderIdMatch[1]) : undefined;
      const criteria: AdminOrderListCriteria = {
        page,
        pageSize,
        ...(status ? { status } : {}),
        ...(search ? { search } : {}),
        ...(orderId !== undefined ? { orderId } : {}),
      };
      return repository.getAllOrders(criteria);
    },

    async updateOrderStatus(
      id: number,
      status: string,
      context: AdminMutationContext,
    ) {
      const parsedStatus = orderStatusSchema.safeParse(status);
      if (!parsedStatus.success) {
        throw new ValidationError("Invalid order status");
      }
      const order = await repository.updateOrderStatus(id, parsedStatus.data);
      if (!order) throw new NotFoundError("Order");
      audit({
        event: "admin.order.status.updated",
        ...context,
        orderId: id,
        status: parsedStatus.data,
      });
      return order;
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
