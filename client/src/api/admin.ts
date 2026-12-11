import {
  api,
  buildUrl,
  type AdminListQuery,
  type AdminInventoryItem,
  type AdminLowStockItem,
  type AdminOrder,
  type AdminOrderListQuery,
  type AdminOrderListResponse,
  type AdminOutOfStockItem,
  type AdminProductCreate,
  type AdminProductUpdate,
  type AdminProductImageUpload,
  type AdminProductImageUploadResponse,
  type AdminRole,
  type AdminRoleUpdate,
  type AdminStaff,
  type AdminStaffCreate,
  type AdminStaffListResponse,
  type AdminStatsResponse,
  type AdminCustomerListQuery,
  type AdminCustomerListResponse,
  type AdminCustomerOrdersResponse,
  type AdminCustomerResponse,
  type AdminUserListResponse,
  type AdminUserResponse,
  type OrderStatus,
  type PermissionResponse,
  type Product,
  type RolePermissionsResponse,
} from "@shared/routes";
import { apiFetchJson, apiRequest, apiRequestJson } from "./http";

export type AdminStats = AdminStatsResponse;
export type AdminUser = AdminUserResponse;
export type AdminCustomer = AdminCustomerResponse;

function queryUrl(path: string, values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return `${path}?${params}`;
}

export async function fetchAdminStats(): Promise<AdminStats> {
  return apiFetchJson(api.admin.stats.path, api.admin.stats.responses[200]);
}

export async function fetchAdminInventory(): Promise<AdminInventoryItem[]> {
  return apiFetchJson(api.admin.inventory.path, api.admin.inventory.responses[200]);
}

export async function fetchAdminLowStock(): Promise<AdminLowStockItem[]> {
  return apiFetchJson(api.admin.lowStock.path, api.admin.lowStock.responses[200]);
}

export async function fetchAdminOutOfStock(): Promise<AdminOutOfStockItem[]> {
  return apiFetchJson(api.admin.outOfStock.path, api.admin.outOfStock.responses[200]);
}

export async function fetchAdminUsers(
  input: Partial<AdminListQuery> = {},
): Promise<AdminUserListResponse> {
  const query = api.admin.users.query.parse(input);
  const url = queryUrl(api.admin.users.path, query);
  return apiFetchJson(url, api.admin.users.responses[200]);
}

export async function fetchAdminCustomers(
  input: Partial<AdminCustomerListQuery> = {},
): Promise<AdminCustomerListResponse> {
  const query = api.admin.customers.query.parse(input);
  const url = queryUrl(api.admin.customers.path, query);
  return apiFetchJson(url, api.admin.customers.responses[200]);
}

export async function fetchAdminCustomer(id: number): Promise<AdminCustomer> {
  const url = buildUrl(api.admin.customer.path, { id });
  return apiFetchJson(url, api.admin.customer.responses[200]);
}

export async function fetchAdminCustomerOrders(
  id: number,
): Promise<AdminCustomerOrdersResponse> {
  const url = buildUrl(api.admin.customerOrders.path, { id });
  return apiFetchJson(url, api.admin.customerOrders.responses[200]);
}

export async function fetchAdminOrders(
  input: Partial<AdminOrderListQuery> = {},
): Promise<AdminOrderListResponse> {
  const query = api.admin.orders.query.parse(input);
  const url = queryUrl(api.admin.orders.path, query);
  return apiFetchJson(url, api.admin.orders.responses[200]);
}

export async function updateAdminProduct(
  id: number,
  values: AdminProductUpdate,
): Promise<Product> {
  const url = buildUrl(api.admin.updateProduct.path, { id });
  return apiRequestJson(
    api.admin.updateProduct.method,
    url,
    api.admin.updateProduct.input.parse(values),
    api.admin.updateProduct.responses[200],
  );
}

export async function createAdminProductImageUpload(
  id: number,
  input: AdminProductImageUpload,
): Promise<AdminProductImageUploadResponse> {
  const url = buildUrl(api.admin.createProductImageUpload.path, { id });
  return apiRequestJson(
    api.admin.createProductImageUpload.method,
    url,
    api.admin.createProductImageUpload.input.parse(input),
    api.admin.createProductImageUpload.responses[201],
  );
}

export async function archiveAdminProduct(id: number): Promise<void> {
  const url = buildUrl(api.admin.archiveProduct.path, { id });
  await apiRequest(api.admin.archiveProduct.method, url);
}

export async function createAdminProduct(values: AdminProductCreate): Promise<Product> {
  const input = api.admin.createProduct.input.parse(values);
  return apiRequestJson(
    api.admin.createProduct.method,
    api.admin.createProduct.path,
    input,
    api.admin.createProduct.responses[201],
  );
}

export async function updateAdminOrderStatus(
  id: number,
  status: OrderStatus,
): Promise<AdminOrder> {
  const url = buildUrl(api.admin.updateOrderStatus.path, { id });
  return apiRequestJson(
    api.admin.updateOrderStatus.method,
    url,
    api.admin.updateOrderStatus.input.parse({ status }),
    api.admin.updateOrderStatus.responses[200],
  );
}

export async function fetchAdminStaff(): Promise<AdminStaffListResponse> {
  return apiFetchJson(api.admin.staff.path, api.admin.staff.responses[200]);
}

export async function createAdminStaff(input: AdminStaffCreate): Promise<AdminStaff> {
  const data = api.admin.createStaff.input.parse(input);
  return apiRequestJson(
    api.admin.createStaff.method,
    api.admin.createStaff.path,
    data,
    api.admin.createStaff.responses[201],
  );
}

export async function updateAdminStaffRole(
  id: number,
  role: AdminRole,
): Promise<AdminStaff> {
  const url = buildUrl(api.admin.updateStaffRole.path, { id });
  const input: AdminRoleUpdate = api.admin.updateStaffRole.input.parse({ role });
  return apiRequestJson(
    api.admin.updateStaffRole.method,
    url,
    input,
    api.admin.updateStaffRole.responses[200],
  );
}

export async function deactivateAdminStaff(id: number): Promise<void> {
  const url = buildUrl(api.admin.deactivateStaff.path, { id });
  await apiRequest(api.admin.deactivateStaff.method, url);
}

export async function fetchAdminRoles(): Promise<AdminRole[]> {
  return apiFetchJson(api.rbac.roles.path, api.rbac.roles.responses[200]);
}

export async function fetchPermissions(): Promise<PermissionResponse[]> {
  return apiFetchJson(api.rbac.permissions.path, api.rbac.permissions.responses[200]);
}

export async function fetchRolePermissions(role: AdminRole): Promise<RolePermissionsResponse> {
  const url = buildUrl(api.rbac.rolePermissions.path, { role });
  return apiFetchJson(url, api.rbac.rolePermissions.responses[200]);
}

export async function updateRolePermissions(
  role: AdminRole,
  permissions: string[],
): Promise<RolePermissionsResponse> {
  const url = buildUrl(api.rbac.updateRolePermissions.path, { role });
  const input = api.rbac.updateRolePermissions.input.parse({ permissions });
  return apiRequestJson(
    api.rbac.updateRolePermissions.method,
    url,
    input,
    api.rbac.updateRolePermissions.responses[200],
  );
}
