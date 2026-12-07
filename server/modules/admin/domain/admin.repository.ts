import type { AdminListQuery, OrderStatus } from "../../../../lib/api-zod/src";
import type {
  AdminOrder,
  AdminOrderListCriteria,
  AdminProduct,
  AdminStats,
  AdminInventoryItem,
  AdminOutOfStockItem,
  OrderListResult,
  ProductCreate,
  ProductUpdate,
  UserListResult,
} from "./admin.entity";

export interface AdminRepository {
  getStats(): Promise<AdminStats>;
  getInventory(): Promise<AdminInventoryItem[]>;
  getLowStock(threshold: number): Promise<AdminInventoryItem[]>;
  getOutOfStock(): Promise<AdminOutOfStockItem[]>;
  getUsers(query: AdminListQuery): Promise<UserListResult>;
  createProduct(data: ProductCreate): Promise<AdminProduct>;
  updateProduct(id: number, data: ProductUpdate): Promise<AdminProduct | null>;
  getAllOrders(criteria: AdminOrderListCriteria): Promise<OrderListResult>;
  updateOrderStatus(id: number, status: OrderStatus): Promise<AdminOrder | null>;
}
