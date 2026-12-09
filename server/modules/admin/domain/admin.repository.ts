import type {
  AdminCustomerListQuery,
  AdminListQuery,
  OrderStatus,
} from "../../../../lib/api-zod/src";
import type {
  AdminOrder,
  AdminOrderListCriteria,
  AdminProduct,
  AdminStats,
  AdminInventoryItem,
  AdminOutOfStockItem,
  AdminCustomer,
  AdminCustomerOrder,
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
  findCustomers(query: AdminCustomerListQuery): Promise<AdminCustomer[]>;
  countCustomers(query: AdminCustomerListQuery): Promise<number>;
  findCustomerById(id: number): Promise<AdminCustomer | null>;
  findCustomerOrders(id: number): Promise<AdminCustomerOrder[]>;
  createProduct(data: ProductCreate): Promise<AdminProduct>;
  updateProduct(id: number, data: ProductUpdate): Promise<AdminProduct | null>;
  archiveProduct(id: number): Promise<boolean>;
  getAllOrders(criteria: AdminOrderListCriteria): Promise<OrderListResult>;
  updateOrderStatus(id: number, status: OrderStatus): Promise<AdminOrder | null>;
}
