import type { z } from "zod";
import {
  adminListQuerySchema,
  adminCustomerListQuerySchema,
  adminCustomerResponseSchema,
  adminCustomerOrderSchema,
  adminOrderListQuerySchema,
  adminOrderListResponseSchema,
  adminOrderResponseSchema,
  adminOrderStatusUpdateSchema,
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminStatsResponseSchema,
  adminUserListResponseSchema,
  adminUserResponseSchema,
  orderStatusSchema,
  productResponseSchema,
} from "../../../../lib/api-zod/src";
import type { AuditEvent } from "../../audit/domain/audit.entity";
import type {
  AdminInventoryItem,
  AdminOutOfStockItem,
} from "../domain/admin.entity";

export type GetAdminUsersQuery = z.infer<typeof adminListQuerySchema>;
export type CustomerListQueryDto = z.infer<typeof adminCustomerListQuerySchema>;
export type CustomerDto = z.infer<typeof adminCustomerResponseSchema>;
export type CustomerOrderDto = z.infer<typeof adminCustomerOrderSchema>;
export type GetAdminOrdersQuery = z.infer<typeof adminOrderListQuerySchema>;
export type CreateAdminProduct = z.infer<typeof adminProductCreateSchema>;
export type UpdateAdminProduct = z.infer<typeof adminProductUpdateSchema>;
export type UpdateAdminOrderStatus = z.infer<typeof orderStatusSchema>;
export type AdminOrderStatusUpdateDto = z.infer<typeof adminOrderStatusUpdateSchema>;
export type AdminStatsResponseDto = z.infer<typeof adminStatsResponseSchema>;
export type AdminUserResponseDto = z.infer<typeof adminUserResponseSchema>;
export type AdminUsersResponseDto = z.infer<typeof adminUserListResponseSchema>;
export type AdminOrderResponseDto = z.infer<typeof adminOrderResponseSchema>;
export type AdminOrdersResponseDto = z.infer<typeof adminOrderListResponseSchema>;
export type AdminProductResponseDto = z.infer<typeof productResponseSchema>;
export type InventoryItemDto = AdminInventoryItem;
export interface LowStockItemDto extends InventoryItemDto {
  threshold: number;
}
export type OutOfStockItemDto = AdminOutOfStockItem;

export interface AdminMutationContext {
  actorId: number;
  requestId?: string;
}

export type AdminAuditEvent = Extract<
  AuditEvent,
  {
    event:
      | "admin.product.created"
      | "admin.product.updated"
      | "admin.product.image.upload.started"
      | "admin.product.archived"
      | "admin.order.status.updated";
  }
>;

export type AdminAuditPort = (event: AdminAuditEvent) => void;
