import type {
  AdminListQuery,
  AdminOrderListQuery,
  OrderStatus,
} from "../../../../lib/api-zod/src";
import type { AuditEvent } from "../../audit/domain/audit.entity";
import type { ProductUpdate } from "../domain/admin.entity";

export type GetAdminUsersQuery = AdminListQuery;
export type GetAdminOrdersQuery = AdminOrderListQuery;
export type UpdateAdminProduct = ProductUpdate;
export type UpdateAdminOrderStatus = OrderStatus;

export interface AdminMutationContext {
  actorId: number;
  requestId?: string;
}

export type AdminAuditEvent = Extract<
  AuditEvent,
  { event: "admin.product.updated" | "admin.order.status.updated" }
>;

export type AdminAuditPort = (event: AdminAuditEvent) => void;
