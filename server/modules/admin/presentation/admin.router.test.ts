import assert from "node:assert/strict";
import test from "node:test";
import type { AdminRole, AdminStaffCreate } from "../../../../lib/api-zod/src";
import { startHttpTestServer } from "../../../test-utils/http";
import { NotFoundError } from "../../../utils/errors";
import type { CreateAdminProduct } from "../application/admin.dto";
import type { AdminOrder } from "../domain/admin.entity";
import type { AdminMutationContext } from "../application/admin.dto";
import type { StaffMutationContext } from "../domain/staff.entity";
import {
  createAdminRouter,
  type AdminPermissionGuard,
  type AdminRouterService,
} from "./admin.router";

const order = {
  id: 11,
  userId: 42,
  total: 240,
  currency: "USD",
  status: "Processing",
  address: "12 Oak Street",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  user: { id: 42, username: "member", name: "Member" },
  items: [],
} satisfies AdminOrder;

function createService(): {
  service: AdminRouterService;
  createdProducts: CreateAdminProduct[];
  archivedProducts: number[];
  createdStaff: AdminStaffCreate[];
  staffContexts: StaffMutationContext[];
  updatedStaffRoles: Array<{ id: number; role: AdminRole }>;
  deactivatedStaffIds: number[];
  updatedStatuses: string[];
  listQueries: unknown[];
  mutationContexts: AdminMutationContext[];
} {
  const updatedStatuses: string[] = [];
  const createdProducts: CreateAdminProduct[] = [];
  const archivedProducts: number[] = [];
  const createdStaff: AdminStaffCreate[] = [];
  const staffContexts: StaffMutationContext[] = [];
  const updatedStaffRoles: Array<{ id: number; role: AdminRole }> = [];
  const deactivatedStaffIds: number[] = [];
  const listQueries: unknown[] = [];
  const mutationContexts: AdminMutationContext[] = [];
  const service: AdminRouterService = {
    async getStats() {
      return {
        productCount: 1,
        userCount: 1,
        orderCount: 1,
        reviewCount: 0,
        totalInventoryValue: 480,
        lowStock: 1,
        outOfStock: 0,
      };
    },
    async getInventory() {
      return [];
    },
    async getLowStock() {
      return [];
    },
    async getOutOfStock() {
      return [];
    },
    async getUsers(query) {
      listQueries.push(query);
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    },
    async getStaff() {
      return [];
    },
    async createStaff(input: AdminStaffCreate, context: StaffMutationContext) {
      createdStaff.push(input);
      staffContexts.push(context);
      return {
        id: 12,
        username: input.username,
        email: input.email,
        name: input.name,
        role: input.role,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      };
    },
    async updateStaffRole(id: number, role: AdminRole, context: StaffMutationContext) {
      updatedStaffRoles.push({ id, role });
      staffContexts.push(context);
      return {
        id,
        username: "staff",
        email: "staff@example.test",
        name: "Staff",
        role,
        isActive: true,
        createdAt: "2026-01-01T00:00:00.000Z",
      };
    },
    async deactivateStaff(id: number, context: StaffMutationContext) {
      deactivatedStaffIds.push(id);
      staffContexts.push(context);
    },
    async getCustomers(query) {
      listQueries.push(query);
      return { customers: [], total: 0, page: query.page, pageSize: query.pageSize };
    },
    async getCustomerById(id) {
      return {
        id,
        username: "member",
        email: "member@example.com",
        name: "Member",
        createdAt: "2026-01-01T00:00:00.000Z",
        orderCount: 1,
      };
    },
    async getCustomerOrders(id) {
      return [{
        id,
        status: "Processing",
        total: 2500,
        currency: "USD",
        createdAt: "2026-01-01T00:00:00.000Z",
        items: [],
      }];
    },
    async createProduct(data, context) {
      createdProducts.push(data);
      mutationContexts.push(context);
      return {
        id: 8,
        name: data.name,
        description: data.description,
        price: data.price,
        currency: data.currency,
        category: data.category,
        image: data.image,
        stock: data.stock,
        material: data.material ?? "Premium Grade",
        materials: [data.material ?? "Premium Grade"],
        warranty: data.warranty ?? "Lifetime",
        origin: data.origin ?? "Studio Crafted",
        assembly: data.assembly ?? "White Glove",
        colors: data.colors ?? [],
        images: [{
          id: 1,
          url: data.image,
          altText: data.name,
          position: 0,
        }],
      };
    },
    async createProductImageUpload(id, _data, context) {
      mutationContexts.push(context);
      return {
        url: "https://bucket.example.test",
        fields: { key: `uploads/${id}/test.jpg` },
        uploadId: 5,
      };
    },
    async updateProduct(_id, _data, context) {
      mutationContexts.push(context);
      throw new NotFoundError("Product");
    },
    async archiveProduct(id, context) {
      archivedProducts.push(id);
      mutationContexts.push(context);
    },
    async getAllOrders(query) {
      listQueries.push(query);
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
        summary: {
          orderCount: 0,
          totalRevenue: 0,
          processingCount: 0,
          shippedCount: 0,
          deliveredCount: 0,
        },
      };
    },
    async updateOrderStatus(_id, status, context) {
      mutationContexts.push(context);
      updatedStatuses.push(status);
      return { ...order, status };
    },
  };
  return {
    service,
    createdProducts,
    archivedProducts,
    createdStaff,
    staffContexts,
    updatedStaffRoles,
    deactivatedStaffIds,
    updatedStatuses,
    listQueries,
    mutationContexts,
  };
}

const allowAdmin: AdminPermissionGuard = () => (_req, _res, next) => next();

test("admin routes return data and accept supported order status updates", async (t) => {
  const { service, updatedStatuses, listQueries } = createService();
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );

  const users = await fetch(`${baseUrl}/api/admin/users?page=2&pageSize=10`);
  assert.equal(users.status, 200);
  assert.deepEqual(await users.json(), {
    items: [],
    total: 0,
    page: 2,
    pageSize: 10,
  });

  const orders = await fetch(
    `${baseUrl}/api/admin/orders?page=3&pageSize=5&status=Shipped&search=chair`,
  );
  assert.equal(orders.status, 200);
  assert.deepEqual((await orders.json()).summary, {
    orderCount: 0,
    totalRevenue: 0,
    processingCount: 0,
    shippedCount: 0,
    deliveredCount: 0,
  });
  assert.deepEqual(listQueries, [
    { page: 2, pageSize: 10 },
    { page: 3, pageSize: 5, status: "Shipped", search: "chair" },
  ]);

  const status = await fetch(`${baseUrl}/api/admin/orders/11/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "Shipped" }),
  });
  assert.equal(status.status, 200);
  assert.equal((await status.json()).status, "Shipped");
  assert.deepEqual(updatedStatuses, ["Shipped"]);
});

test("admin customer routes return paginated customers, detail, and orders", async (t) => {
  const { service } = createService();
  service.getCustomers = async (query) => ({
    customers: [{
      id: 42,
      username: "member",
      email: "member@example.com",
      name: "Member",
      createdAt: "2026-01-01T00:00:00.000Z",
      orderCount: 2,
    }],
    total: 1,
    page: query.page,
    pageSize: query.pageSize,
  });
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );

  const customers = await fetch(`${baseUrl}/api/admin/customers?page=1&pageSize=25&search=member`);
  assert.equal(customers.status, 200);
  assert.equal((await customers.json()).total, 1);

  const detail = await fetch(`${baseUrl}/api/admin/customers/42`);
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).name, "Member");

  const orders = await fetch(`${baseUrl}/api/admin/customers/42/orders`);
  assert.equal(orders.status, 200);
  assert.equal((await orders.json()).length, 1);
});

test("admin inventory routes return inventory, low-stock, and out-of-stock items", async (t) => {
  const { service } = createService();
  service.getInventory = async () => [
    { id: 8, name: "Low stock chair", stock: 2, priceCents: 12500, currency: "USD" },
  ];
  service.getLowStock = async () => [
    { id: 8, name: "Low stock chair", stock: 2, priceCents: 12500, currency: "USD", threshold: 5 },
  ];
  service.getOutOfStock = async () => [
    { id: 9, name: "Sold out lamp", priceCents: 5000, currency: "USD" },
  ];
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );

  const inventory = await fetch(`${baseUrl}/api/admin/inventory`);
  assert.equal(inventory.status, 200);
  assert.deepEqual(await inventory.json(), [
    { id: 8, name: "Low stock chair", stock: 2, priceCents: 12500, currency: "USD" },
  ]);

  const lowStock = await fetch(`${baseUrl}/api/admin/inventory/low-stock`);
  assert.equal(lowStock.status, 200);
  assert.deepEqual(await lowStock.json(), [
    { id: 8, name: "Low stock chair", stock: 2, priceCents: 12500, currency: "USD", threshold: 5 },
  ]);

  const outOfStock = await fetch(`${baseUrl}/api/admin/inventory/out-of-stock`);
  assert.equal(outOfStock.status, 200);
  assert.deepEqual(await outOfStock.json(), [
    { id: 9, name: "Sold out lamp", priceCents: 5000, currency: "USD" },
  ]);
});

test("admin product creation validates input, passes actor context, and returns 201", async (t) => {
  const { service, createdProducts, mutationContexts } = createService();
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );
  const input = {
    name: "Test Product",
    description: "Test description",
    price: 10000,
    currency: "USD",
    category: "Seating",
    image: "https://example.com/image.jpg",
    stock: 10,
  };

  const response = await fetch(`${baseUrl}/api/admin/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    id: 8,
    name: input.name,
    description: input.description,
    price: input.price,
    currency: input.currency,
    category: input.category,
    image: input.image,
    stock: input.stock,
    material: "Premium Grade",
    materials: ["Premium Grade"],
    warranty: "Lifetime",
    origin: "Studio Crafted",
    assembly: "White Glove",
    colors: [],
    images: [{
      id: 1,
      url: input.image,
      altText: input.name,
      position: 0,
    }],
  });
  assert.deepEqual(createdProducts, [input]);
  assert.deepEqual(mutationContexts, [{ actorId: 42 }]);
});

test("admin product image upload validates input and passes the authorized actor context", async (t) => {
  const { service, mutationContexts } = createService();
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );
  const response = await fetch(`${baseUrl}/api/admin/products/8/images/uploads`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contentType: "image/webp", contentLength: 2048 }),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    url: "https://bucket.example.test",
    fields: { key: "uploads/8/test.jpg" },
    uploadId: 5,
  });
  assert.deepEqual(mutationContexts, [{ actorId: 42 }]);

  const invalid = await fetch(`${baseUrl}/api/admin/products/8/images/uploads`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contentType: "image/svg+xml", contentLength: 2048 }),
  });
  assert.equal(invalid.status, 400);
});

test("admin product deletion requires product.write and passes actor context", async (t) => {
  const { service, archivedProducts, mutationContexts } = createService();
  const permissions: string[] = [];
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, (permission) => {
      permissions.push(permission);
      return allowAdmin(permission);
    }),
    { mountPath: "/api/admin", userId: 42 },
  );

  const response = await fetch(`${baseUrl}/api/admin/products/8`, { method: "DELETE" });

  assert.equal(response.status, 204);
  assert.equal(permissions.filter((permission) => permission === "product.write").length, 4);
  assert.deepEqual(archivedProducts, [8]);
  assert.deepEqual(mutationContexts, [{ actorId: 42 }]);
});

test("admin routes reject invalid status and product inputs before service calls", async (t) => {
  const { service, createdProducts, updatedStatuses } = createService();
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );

  const status = await fetch(`${baseUrl}/api/admin/orders/11/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "Pending" }),
  });
  assert.equal(status.status, 400);
  assert.deepEqual(updatedStatuses, []);

  const product = await fetch(`${baseUrl}/api/admin/products/11`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ stock: -1 }),
  });
  assert.equal(product.status, 400);

  const invalidCreate = await fetch(`${baseUrl}/api/admin/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "",
      description: "Test",
      price: 10000,
      currency: "USD",
      category: "Unknown",
      image: "not-a-url",
      stock: -1,
    }),
  });
  assert.equal(invalidCreate.status, 400);
  assert.deepEqual(createdProducts, []);
});

test("admin mutations pass actor context to the application service", async (t) => {
  const { service, mutationContexts } = createService();
  const updatedProductInputs: unknown[] = [];
  service.updateProduct = async (id, data, context) => {
    mutationContexts.push(context);
    updatedProductInputs.push(data);
    return {
      id,
      name: "Test chair",
      description: "Test description",
      price: data.price ?? 100,
      category: "seating",
      image: "chair.jpg",
      stock: data.stock ?? 2,
      material: "wood",
      materials: ["wood"],
      warranty: "lifetime",
      origin: "local",
      assembly: "included",
      colors: [],
      images: [],
    };
  };
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );

  const productUpdate = {
    name: "Updated chair",
    description: "Updated description",
    price: 32500,
    currency: "USD",
    category: "Seating",
    stock: 12,
    warranty: "10 years",
    origin: "Local",
    assembly: "Included",
    materials: ["Oak", "Steel"],
    colors: ["Natural", "Black"],
    images: [
      { id: 3, altText: "Front view" },
      { uploadId: 5, altText: "Side view" },
    ],
  };
  const productResponse = await fetch(`${baseUrl}/api/admin/products/7`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(productUpdate),
  });
  assert.equal(productResponse.status, 200);
  assert.deepEqual(updatedProductInputs, [productUpdate]);

  const response = await fetch(`${baseUrl}/api/admin/orders/11/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "Delivered" }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(mutationContexts, [{ actorId: 42 }, { actorId: 42 }]);
});

test("admin routes enforce the configured authorization middleware and map service errors", async (t) => {
  const { service } = createService();
  const unauthorizedUrl = await startHttpTestServer(
    t,
    createAdminRouter(service),
    { mountPath: "/api/admin" },
  );
  const unauthorized = await fetch(`${unauthorizedUrl}/api/admin/users`);
  assert.equal(unauthorized.status, 401);

  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );
  const missing = await fetch(`${baseUrl}/api/admin/products/99`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ price: 99 }),
  });

  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, "NOT_FOUND");
});

test("staff routes validate inputs, return password-free data, and pass actor context", async (t) => {
  const { service, createdStaff, staffContexts, updatedStaffRoles, deactivatedStaffIds } = createService();
  service.getStaff = async () => [{
    id: 8,
    username: "manager",
    email: "manager@example.test",
    name: "Manager",
    role: "manager",
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  }];
  const baseUrl = await startHttpTestServer(
    t,
    createAdminRouter(service, allowAdmin),
    { mountPath: "/api/admin", userId: 42 },
  );

  const list = await fetch(`${baseUrl}/api/admin/staff`);
  assert.equal(list.status, 200);
  assert.equal((await list.json())[0].role, "manager");

  const invalid = await fetch(`${baseUrl}/api/admin/staff`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "m", role: "manager" }),
  });
  assert.equal(invalid.status, 400);
  assert.equal(createdStaff.length, 0);

  const created = await fetch(`${baseUrl}/api/admin/staff`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "manager-2",
      email: "MANAGER2@example.test",
      name: "Manager Two",
      password: "temporary-password",
      role: "manager",
    }),
  });
  assert.equal(created.status, 201);
  const createdPayload = await created.json();
  assert.equal(createdPayload.email, "manager2@example.test");
  assert.equal("password" in createdPayload, false);

  const updated = await fetch(`${baseUrl}/api/admin/staff/8/role`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ role: "warehouse" }),
  });
  assert.equal(updated.status, 200);
  assert.deepEqual(updatedStaffRoles, [{ id: 8, role: "warehouse" }]);

  const deactivated = await fetch(`${baseUrl}/api/admin/staff/8`, { method: "DELETE" });
  assert.equal(deactivated.status, 204);
  assert.deepEqual(deactivatedStaffIds, [8]);
  assert.equal(createdStaff[0]?.password, "temporary-password");
  assert.equal(staffContexts.length, 3);
  assert.ok(staffContexts.every(({ actorId }) => actorId === 42));
});
