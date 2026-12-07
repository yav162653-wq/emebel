import { orderStatusSchema } from "../../../../lib/api-zod/src";
import { NotFoundError, ValidationError } from "../../../utils/errors";
import type { AdminRepository } from "../domain/admin.repository";
import type {
  AdminMutationContext,
  AdminAuditPort,
  CreateAdminProduct,
} from "./admin.dto";
import type {
  AdminOrderListCriteria,
  ProductUpdate,
} from "../domain/admin.entity";
import type { AdminListQuery, AdminOrderListQuery } from "../../../../lib/api-zod/src";

export const ORDER_STATUSES = orderStatusSchema.options;

export interface AdminServiceDependencies {
  repository: AdminRepository;
  audit: AdminAuditPort;
}

export function createAdminService({ repository, audit }: AdminServiceDependencies) {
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

    async createProduct(
      data: CreateAdminProduct,
      context: AdminMutationContext,
    ) {
      const { priceCents, ...productData } = data;
      const product = await repository.createProduct({
        ...productData,
        price: priceCents,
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
      const product = await repository.updateProduct(id, data);
      if (!product) throw new NotFoundError("Product");
      audit({
        event: "admin.product.updated",
        ...context,
        productId: id,
        changedFields: Object.keys(data),
      });
      return product;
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
