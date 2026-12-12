import assert from "node:assert/strict";
import test from "node:test";
import type { AdminAuditEvent } from "./admin.dto";
import {
  createAdminService as createAdminServiceImplementation,
  ORDER_STATUSES,
  type AdminServiceDependencies,
} from "./admin.service";
import type {
  AdminOrder,
  AdminOrderListCriteria,
  AdminProduct,
  ProductCreate,
} from "../domain/admin.entity";
import type { AdminRepository } from "../domain/admin.repository";
import type { StaffRepository } from "../domain/staff.repository";
import type { PasswordHasher } from "../../../../packages/platform/src";
import type { ProductMediaStorage } from "../../product-media/domain/product-media.entity";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "../../../utils/errors";
import { LastActiveAdminError } from "../domain/staff.errors";

const product: AdminProduct = {
  id: 7,
  name: "Test chair",
  description: "Test description",
  price: 250,
  currency: "USD",
  category: "seating",
  image: "chair.jpg",
  stock: 2,
  material: "wood",
  materials: ["wood"],
  warranty: "lifetime",
  origin: "local",
  assembly: "included",
  colors: [],
  images: [],
};

const order: AdminOrder = {
  id: 11,
  userId: 42,
  total: 240,
  currency: "USD",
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
      return {
        product,
        changes: { price: { before: 200, after: 250 } },
      };
    },
    async createProductImageUpload() {
      return null;
    },
    async findProductImageUploads() {
      return [];
    },
    async archiveProduct() {
      return true;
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

const defaultStaffRepository: StaffRepository = {
  async findStaff() {
    return [];
  },
  async createStaff(input) {
    const { passwordHash: _passwordHash, ...staff } = input;
    return { ...staff, id: 1, isActive: true, createdAt: new Date("2026-01-01T00:00:00.000Z") };
  },
  async updateStaffRole() {
    return null;
  },
  async deactivateStaff() {
    return null;
  },
};

const defaultPasswordHasher: PasswordHasher = {
  hash: async (value) => `hashed:${value}`,
  verify: async (value, hash) => hash === `hashed:${value}`,
};

function createAdminService(
  dependencies: Pick<AdminServiceDependencies, "repository" | "audit">
    & Partial<Pick<AdminServiceDependencies, "staffRepository" | "passwordHasher" | "getBaseCurrency">>,
) {
  return createAdminServiceImplementation({
    ...dependencies,
    staffRepository: dependencies.staffRepository ?? defaultStaffRepository,
    passwordHasher: dependencies.passwordHasher ?? defaultPasswordHasher,
  });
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
  await service.archiveProduct(7, { actorId: 42, requestId: "req-archive" });
  await service.updateOrderStatus(11, "Delivered", { actorId: 42 });

  assert.deepEqual(events, [
    {
      event: "admin.product.updated",
      actorId: 42,
      requestId: "req-7",
      productId: 7,
      changedFields: ["price"],
      changes: { price: { before: 200, after: 250 } },
    },
    {
      event: "admin.product.archived",
      actorId: 42,
      requestId: "req-archive",
      productId: 7,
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
  const missingArchiveService = createAdminService({
    repository: createRepository({
      async archiveProduct() {
        return false;
      },
    }),
    audit: (event) => events.push(event),
  });
  await assert.rejects(
    missingArchiveService.archiveProduct(99, { actorId: 42 }),
    (error: unknown) => error instanceof NotFoundError,
  );
  assert.equal(events.length, 3);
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
    price: 12500,
    currency: "USD",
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
    price: input.price,
    currency: input.currency,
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

test("admin product creation uses the configured store currency when none is supplied", async () => {
  const createInputs: ProductCreate[] = [];
  const service = createAdminService({
    repository: createRepository({
      async createProduct(data) {
        createInputs.push(data);
        return { ...product, ...data };
      },
    }),
    audit: () => undefined,
    getBaseCurrency: async () => "RUB",
  });

  await service.createProduct({
    name: "Configured chair",
    description: "",
    price: 12500,
    category: "Other",
    image: "",
    stock: 0,
  }, { actorId: 42 });

  assert.equal(createInputs[0]?.currency, "RUB");
  assert.equal(createInputs[0]?.category, "Other");
  assert.equal(createInputs[0]?.stock, 0);
});

test("admin product image upload creates a short-lived policy and promotes verified uploads", async () => {
  const now = new Date();
  const upload = {
    id: 5,
    productId: 7,
    storageKey: "uploads/7/01234567-89ab-cdef-0123-456789abcdef.jpg",
    contentType: "image/jpeg",
    contentLength: 1024,
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    consumedAt: null,
  };
  const operations: string[] = [];
  const events: AdminAuditEvent[] = [];
  let createdUpload = upload;
  const media: ProductMediaStorage = {
    async createUploadPolicy(input) {
      operations.push("sign");
      return { url: "https://bucket.example.test", fields: { key: input.storageKey } };
    },
    async createReadUrl(storageKey) {
      operations.push(`read:${storageKey}`);
      return `https://bucket.example.test/${storageKey}`;
    },
    async verifyUpload(_input) {
      operations.push("verify");
    },
    async promoteUpload(_input) {
      operations.push("promote");
    },
    async deleteObject(_storageKey) {
      operations.push("delete");
    },
    publicUrl(storageKey) {
      return `https://images.example.test/${storageKey}`;
    },
  };
  const service = createAdminService({
    repository: createRepository({
      async createProductImageUpload(input) {
        operations.push("createIntent");
        createdUpload = { ...upload, ...input, id: upload.id };
        return createdUpload;
      },
      async findProductImageUploads() {
        return [createdUpload];
      },
      async updateProduct(_id, data) {
        operations.push("update");
        return {
          product,
          changes: { images: { before: [], after: ["https://images.example.test/products/7/image.jpg"] } },
        };
      },
    }),
    productMedia: media,
    audit: (event) => events.push(event),
  });

  const policy = await service.createProductImageUpload(
    7,
    { contentType: "image/jpeg", contentLength: 1024 },
    { actorId: 42, requestId: "upload-request" },
  );
  assert.deepEqual(policy, {
    url: "https://bucket.example.test",
    fields: { key: createdUpload.storageKey },
    uploadId: 5,
  });

  await service.updateProduct(7, {
    images: [{ id: 2, altText: "Front" }, { uploadId: 5, altText: "Side" }],
  }, { actorId: 42, requestId: "update-request" });

  assert.deepEqual(operations, [
    "createIntent",
    "sign",
    "verify",
    "promote",
    "update",
  ]);
  assert.deepEqual(events, [
    {
      event: "admin.product.image.upload.started",
      actorId: 42,
      requestId: "upload-request",
      productId: 7,
      uploadId: 5,
      contentType: "image/jpeg",
      contentLength: 1024,
    },
    {
      event: "admin.product.updated",
      actorId: 42,
      requestId: "update-request",
      productId: 7,
      changedFields: ["images"],
      changes: {
        images: {
          before: [],
          after: ["https://images.example.test/products/7/image.jpg"],
        },
      },
    },
  ]);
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

test("staff creation hashes the password and maps unique conflicts without returning credentials", async () => {
  let savedPasswordHash = "";
  const service = createAdminService({
    repository: createRepository(),
    staffRepository: {
      ...defaultStaffRepository,
      async createStaff(input) {
        savedPasswordHash = input.passwordHash;
        const { passwordHash: _passwordHash, ...staff } = input;
        return {
          ...staff,
          id: 8,
          isActive: true,
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
        };
      },
    },
    passwordHasher: {
      ...defaultPasswordHasher,
      async hash(value) {
        return `secure-hash:${value}`;
      },
    },
    audit: () => undefined,
  });

  const staff = await service.createStaff({
    username: "manager-1",
    email: "manager@example.test",
    name: "Manager One",
    password: "correct-horse",
    role: "manager",
  }, { actorId: 7 });

  assert.equal(savedPasswordHash, "secure-hash:correct-horse");
  assert.deepEqual(staff, {
    id: 8,
    username: "manager-1",
    email: "manager@example.test",
    name: "Manager One",
    role: "manager",
    isActive: true,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  assert.equal("password" in staff, false);

  const conflictService = createAdminService({
    repository: createRepository(),
    staffRepository: {
      ...defaultStaffRepository,
      async createStaff() {
        throw { code: "P2002" };
      },
    },
    passwordHasher: defaultPasswordHasher,
    audit: () => undefined,
  });
  await assert.rejects(
    conflictService.createStaff({
      username: "manager-1",
      email: "manager@example.test",
      name: "Manager One",
      password: "correct-horse",
      role: "manager",
    }, { actorId: 7 }),
    (error: unknown) => error instanceof ConflictError && error.statusCode === 409,
  );
});

test("staff updates enforce self-protection and last-active-admin protection", async () => {
  let updatedRole = false;
  const service = createAdminService({
    repository: createRepository(),
    staffRepository: {
      ...defaultStaffRepository,
      async updateStaffRole() {
        updatedRole = true;
        throw new LastActiveAdminError();
      },
      async deactivateStaff() {
        throw new LastActiveAdminError();
      },
    },
    audit: () => undefined,
  });

  await assert.rejects(
    service.updateStaffRole(7, "manager", { actorId: 7 }),
    (error: unknown) => error instanceof ForbiddenError && error.statusCode === 403,
  );
  await assert.rejects(
    service.updateStaffRole(7, "admin", { actorId: 7 }),
    (error: unknown) => error instanceof ForbiddenError && error.statusCode === 403,
  );
  assert.equal(updatedRole, false);

  await assert.rejects(
    service.updateStaffRole(8, "manager", { actorId: 7 }),
    (error: unknown) => error instanceof ValidationError && error.statusCode === 400,
  );
  await assert.rejects(
    service.deactivateStaff(8, { actorId: 7 }),
    (error: unknown) => error instanceof ValidationError && error.statusCode === 400,
  );
  await assert.rejects(
    service.deactivateStaff(7, { actorId: 7 }),
    (error: unknown) => error instanceof ForbiddenError && error.statusCode === 403,
  );
});
