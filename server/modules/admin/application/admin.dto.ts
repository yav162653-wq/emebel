import type {
  AdminListQuery,
  AdminOrderListQuery,
  OrderStatus,
} from "../../../../lib/api-zod/src";
import type { ProductUpdate } from "../domain/admin.entity";

export type GetAdminUsersQuery = AdminListQuery;
export type GetAdminOrdersQuery = AdminOrderListQuery;
export type UpdateAdminProduct = ProductUpdate;
export type UpdateAdminOrderStatus = OrderStatus;

export interface AdminMutationContext {
  actorId: number;
  requestId?: string;
}

export type AdminAuditEvent =
  | {
      event: "admin.product.updated";
      actorId: number;
      requestId?: string;
      productId: number;
      changedFields: string[];
    }
  | {
      event: "admin.order.status.updated";
      actorId: number;
      requestId?: string;
      orderId: number;
      status: OrderStatus;
    };

export type AdminAuditPort = (event: AdminAuditEvent) => void;
