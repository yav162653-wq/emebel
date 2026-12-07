import assert from "node:assert/strict";
import test from "node:test";
import type { AdminAuditEvent } from "./admin.dto";
import { createAdminService, ORDER_STATUSES } from "./admin.service";
import type {
  AdminOrder,
  AdminOrderListCriteria,
  AdminProduct,
  ProductCreate,
} from "../domain/admin.entity";
import type { AdminRepository } from "../domain/admin.repository";
import { ValidationError } from "../../../utils/errors";

const product: AdminProduct = {
  id: 7,
  name: "Test chair",
  description: "Test description",
  price: 250,
  category: "seating",
  image: "chair.jpg",
  stock: 2,
  material: "wood",
  warranty: "lifetime",
  origin: "local",
  assembly: "included",
  colors: [],
};

const order: AdminOrder = {
  id: 11,
  userId: 42,
  total: 240,
  status: "Processing",
  address: "12 Oak Street",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  user: { id: 42, username: "member", name: "Member" },
  items: [],
};

function createRepository(
  overrides: Partial<AdminRepository> = {},
): AdminRepository {
  return {
    async getStats() {
      return {
        productCount: 0,
        userCount: 0,
        orderCount: 0,
        reviewCount: 0,
        totalInventoryValue: 0,
        lowStock: 0,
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
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    },
    async findCustomers(query) {
      return [];
    },
    async countCustomers(query) {
      return 0;
    },
    async findCustomerById() {
      return null;
    },
    async findCustomerOrders() {
      return [];
    },
    async createProduct(data) {
      return { ...product, ...data };
    },
    async updateProduct() {
      return product;
    },
    async getAllOrders(query) {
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
    async updateOrderStatus() {
      return order;
    },
    ...overrides,
  };
}

test("admin customer service combines list counts and serializes customer dates", async () => {
  const service = createAdminService({
    repository: createRepository({
      async findCustomers(query) {
        return [{
          id: 42,
          username: "member",
          email: "member@example.com",
          name: "Member",
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          orderCount: 2,
        }];
      },
      async countCustomers() {
        return 1;
      },
    }),
    audit: () => undefined,
  });

  assert.deepEqual(
    await service.getCustomers({ page: 2, pageSize: 10, search: "member" }),
    {
      customers: [{
        id: 42,
        username: "member",
        email: "member@example.com",
        name: "Member",
        createdAt: "2026-01-01T00:00:00.000Z",
        orderCount: 2,
      }],
      total: 1,
      page: 2,
      pageSize: 10,
    },
  );
});

test("admin inventory service delegates lists and annotates the low-stock threshold", async () => {
  const inventory = [
    { id: 1, name: "Chair", stock: 2, priceCents: 15000 },
    { id: 2, name: "Table", stock: 10, priceCents: 32000 },
  ];
  const outOfStock = [{ id: 3, name: "Lamp", priceCents: 8000 }];
  const thresholds: number[] = [];
  const service = createAdminService({
    repository: createRepository({
      async getInventory() {
        return inventory;
      },
      async getLowStock(threshold) {
        thresholds.push(threshold);
        return [inventory[0]!];
      },
      async getOutOfStock() {
        return outOfStock;
      },
    }),
    audit: () => undefined,
  });

  assert.deepEqual(await service.getInventory(), inventory);
  assert.deepEqual(await service.getLowStock(), [{ ...inventory[0], threshold: 5 }]);
  assert.deepEqual(await service.getLowStock(3), [{ ...inventory[0], threshold: 3 }]);
  assert.deepEqual(await service.getOutOfStock(), outOfStock);
  assert.deepEqual(thresholds, [5, 3]);
});

test("admin order search maps SP-prefixed and zero-padded IDs to the repository", async () => {
  const criteria: AdminOrderListCriteria[] = [];
  const service = createAdminService({
    repository: createRepository({
      async getAllOrders(query) {
        criteria.push(query);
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
    }),
    audit: () => undefined,
  });

  await service.getAllOrders({ page: 1, pageSize: 25, search: "SP-00011" });
  await service.getAllOrders({
    page: 2,
    pageSize: 10,
    status: "Shipped",
    search: "wood chair",
  });

  assert.deepEqual(criteria, [
    { page: 1, pageSize: 25, search: "SP-00011", orderId: 11 },
    { page: 2, pageSize: 10, status: "Shipped", search: "wood chair" },
  ]);
});

test("admin mutations audit only successful updates with actor and safe metadata", async () => {
  const events: AdminAuditEvent[] = [];
  const service = createAdminService({
    repository: createRepository(),
    audit: (event) => events.push(event),
  });

  await service.updateProduct(7, { price: 250 }, { actorId: 42, requestId: "req-7" });
  await service.updateOrderStatus(11, "Delivered", { actorId: 42 });

  assert.deepEqual(events, [
    {
      event: "admin.product.updated",
      actorId: 42,
      requestId: "req-7",
      productId: 7,
      changedFields: ["price"],
    },
    {
      event: "admin.order.status.updated",
      actorId: 42,
      orderId: 11,
      status: "Delivered",
    },
  ]);

  const missingService = createAdminService({
    repository: createRepository({
      async updateProduct() {
        return null;
      },
    }),
    audit: (event) => events.push(event),
  });
  await assert.rejects(
    missingService.updateProduct(99, { stock: 1 }, { actorId: 42 }),
    { code: "NOT_FOUND" },
  );
  assert.equal(events.length, 2);
});

test("admin product creation maps price cents and audits the created product", async () => {
  const createInputs: ProductCreate[] = [];
  const events: AdminAuditEvent[] = [];
  const service = createAdminService({
    repository: createRepository({
      async createProduct(data) {
        createInputs.push(data);
        return { ...product, ...data };
      },
    }),
    audit: (event) => events.push(event),
  });
  const input = {
    name: "New chair",
    description: "A new chair",
    priceCents: 12500,
    category: "Seating" as const,
    image: "https://example.com/chair.jpg",
    stock: 4,
  };

  const created = await service.createProduct(input, {
    actorId: 42,
    requestId: "req-create",
  });

  assert.equal(created.price, 12500);
  assert.deepEqual(createInputs, [{
    name: input.name,
    description: input.description,
    price: input.priceCents,
    category: input.category,
    image: input.image,
    stock: input.stock,
  }]);
  assert.deepEqual(events, [{
    event: "admin.product.created",
    actorId: 42,
    requestId: "req-create",
    productId: created.id,
  }]);
});

test("admin order status rejects unsupported values as a validation error", async () => {
  const service = createAdminService({
    repository: createRepository(),
    audit: () => undefined,
  });
  await assert.rejects(
    service.updateOrderStatus(1, "Pending", { actorId: 1 }),
    (error: unknown) =>
      error instanceof ValidationError
      && error.statusCode === 400
      && error.code === "VALIDATION_ERROR",
  );
});

test("admin order status accepts only the supported workflow states", () => {
  assert.deepEqual(ORDER_STATUSES, ["Processing", "Shipped", "Delivered"]);
});
