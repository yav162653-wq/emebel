import assert from "node:assert/strict";
import test from "node:test";
import { apiSpec } from "../../api-spec/src";
import {
  apiErrorSchema,
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminProductImageUploadSchema,
  adminStaffCreateSchema,
  permissionSchema,
  rolePermissionsUpdateSchema,
  adminInventoryItemSchema,
  adminLowStockItemSchema,
  adminOutOfStockItemSchema,
  adminCustomerListQuerySchema,
  adminCustomerListResponseSchema,
  adminCustomerOrdersResponseSchema,
  createOrderHeadersSchema,
  csrfTokenResponseSchema,
  externalIdentitySchema,
  registerSchema,
  sitePageUpsertSchema,
  storeSettingsUpdateSchema,
} from "./index";

test("API error contract matches the server error handler payload", () => {
  const parsed = apiErrorSchema.safeParse({
    code: "VALIDATION_ERROR",
    requestId: "request-123",
    errors: [{ field: "email", issue: "invalid_string" }],
  });

  assert.equal(parsed.success, true);
  assert.equal(apiErrorSchema.safeParse({ message: "Invalid email" }).success, false);
});

test("API spec includes the health check and clear-cart route", () => {
  assert.deepEqual(
    [apiSpec.health.get.method, apiSpec.health.get.path],
    ["GET", "/api/health"],
  );
  assert.deepEqual(
    [apiSpec.cart.clear.method, apiSpec.cart.clear.path],
    ["DELETE", "/api/cart"],
  );
  assert.deepEqual(
    [apiSpec.csrf.token.method, apiSpec.csrf.token.path],
    ["GET", "/api/csrf-token"],
  );
  assert.deepEqual(
    [apiSpec.pages.get.method, apiSpec.pages.get.path],
    ["GET", "/api/pages/:slug"],
  );
  assert.equal(csrfTokenResponseSchema.safeParse({ token: "session-token" }).success, true);
});

test("API spec describes Telegram OTP request and verification contracts", () => {
  assert.deepEqual(
    [apiSpec.auth.otpRequest.method, apiSpec.auth.otpRequest.path],
    ["POST", "/api/auth/otp/request"],
  );
  assert.deepEqual(
    apiSpec.auth.otpRequest.input.parse({
      channel: "telegram_otp",
      destination: "@member",
      purpose: "sign_in",
    }),
    {
      channel: "telegram_otp",
      destination: "@member",
      purpose: "sign_in",
    },
  );
  assert.deepEqual(
    apiSpec.auth.otpRequest.responses[202].parse({
      challengeId: "challenge-1",
      expiresAt: "2026-07-14T12:05:00.000Z",
    }),
    {
      challengeId: "challenge-1",
      expiresAt: "2026-07-14T12:05:00.000Z",
    },
  );
  assert.deepEqual(
    [apiSpec.auth.otpVerify.method, apiSpec.auth.otpVerify.path],
    ["POST", "/api/auth/otp/verify"],
  );
  assert.equal(apiSpec.auth.otpVerify.input.safeParse({
    challengeId: "challenge-1",
    code: "123456",
    destination: "@member",
  }).success, true);
});

test("identity link API contracts preserve the owner-bound one-time link token", () => {
  assert.deepEqual(
    [apiSpec.identity.linkRequest.method, apiSpec.identity.linkRequest.path],
    ["POST", "/api/identity/link/request"],
  );
  assert.deepEqual(
    apiSpec.identity.linkRequest.input.parse({
      channel: "telegram_otp",
      destination: "123456789",
    }),
    { channel: "telegram_otp", destination: "123456789" },
  );
  const request = apiSpec.identity.linkRequest.responses[202].parse({
    challengeId: "challenge-1",
    linkToken: "x".repeat(32),
    expiresAt: "2026-12-09T12:05:00.000Z",
  });
  assert.equal(request.linkToken.length, 32);

  assert.deepEqual(
    [apiSpec.identity.linkConfirm.method, apiSpec.identity.linkConfirm.path],
    ["POST", "/api/identity/link/confirm"],
  );
  assert.equal(apiSpec.identity.linkConfirm.input.safeParse({
    linkToken: "x".repeat(32),
    challengeId: "challenge-1",
    code: "123456",
    destination: "123456789",
  }).success, true);
  assert.deepEqual(
    [apiSpec.auth.unlinkIdentity.method, apiSpec.auth.unlinkIdentity.path],
    ["DELETE", "/api/auth/identities/:identityId"],
  );
});

test("readiness contract reports independent database and session-store checks", () => {
  const ready = {
    status: "ready",
    checks: { database: "ok", sessionStore: "ok" },
    timestamp: "2026-11-20T00:00:00.000Z",
  };

  assert.deepEqual(
    [apiSpec.health.ready.get.method, apiSpec.health.ready.get.path],
    ["GET", "/api/ready"],
  );
  assert.deepEqual(apiSpec.health.ready.get.responses[200].parse(ready), ready);
  assert.equal(apiSpec.health.ready.get.responses[503].safeParse({
    ...ready,
    status: "not_ready",
    checks: { database: "error", sessionStore: "ok" },
  }).success, true);
});

test("admin order response contract accepts nullable usernames", () => {
  const payload = {
    items: [{
      id: 1,
      userId: 2,
      total: 2500,
      currency: "USD",
      status: "Processing",
      address: "Test address",
      createdAt: "2026-01-01T00:00:00.000Z",
      items: [],
      user: { id: 2, username: null, name: "Test Member" },
    }],
    total: 1,
    page: 1,
    pageSize: 25,
    summary: {
      orderCount: 1,
      totalRevenue: 2500,
      processingCount: 1,
      shippedCount: 0,
      deliveredCount: 0,
    },
  };

  assert.deepEqual(apiSpec.admin.orders.responses[200].parse(payload), payload);
});

test("admin product creation contract validates supported product fields", () => {
  const input = {
    name: "Test Product",
    description: "Test description",
    price: 10000,
    currency: "USD",
    category: "Seating",
    image: "https://example.com/image.jpg",
    stock: 10,
  };
  assert.deepEqual(adminProductCreateSchema.parse(input), input);
  assert.equal(adminProductCreateSchema.safeParse({
    ...input,
    price: 0,
  }).success, false);
  assert.equal(adminProductCreateSchema.parse({
    ...input,
    price: 3_036_800_000,
  }).price, 3_036_800_000);
  assert.equal(adminProductCreateSchema.safeParse({
    ...input,
    price: Number.MAX_SAFE_INTEGER + 1,
  }).success, false);
  assert.equal(adminProductCreateSchema.safeParse({
    ...input,
    currency: "XYZ",
  }).success, false);
  assert.equal(adminProductCreateSchema.safeParse({
    name: input.name,
    description: input.description,
    priceCents: 3_036_800_000,
    category: input.category,
    image: input.image,
    stock: input.stock,
  }).success, false);
  assert.equal(adminProductCreateSchema.safeParse({
    ...input,
    category: "Other",
  }).success, true);
  assert.deepEqual(adminProductCreateSchema.parse({
    name: input.name,
    price: input.price,
  }), {
    name: input.name,
    description: "",
    price: input.price,
    category: "Other",
    image: "",
    stock: 0,
  });
  assert.equal(adminProductCreateSchema.parse({
    name: input.name,
    price: input.price,
    category: "",
    image: "",
  }).category, "Other");
  assert.deepEqual(
    [apiSpec.admin.createProduct.method, apiSpec.admin.createProduct.path],
    ["POST", "/api/admin/products"],
  );
});

test("store settings accept optional contact and footer values", () => {
  const parsed = storeSettingsUpdateSchema.parse({
    storeName: "",
    baseCurrency: "UZS",
    contactPhone: "",
    contactEmail: "",
    businessAddress: "",
    deliveryInstructions: "",
    paymentInstructions: "",
    footerConfig: {
      sections: { links: false, contact: false, social: true },
      socialLinks: { instagram: "", telegram: "", facebook: "" },
    },
  });
  assert.equal(parsed.storeName, "");
  assert.equal(parsed.contactEmail, "");
  assert.equal(storeSettingsUpdateSchema.safeParse({
    ...parsed,
    footerConfig: {
      ...parsed.footerConfig,
      socialLinks: { instagram: "javascript:alert(1)", telegram: "", facebook: "" },
    },
  }).success, false);
});

test("site page contract supports drafts and requires English content to publish", () => {
  const draft = sitePageUpsertSchema.parse({
    slug: "shipping",
    translations: { uz: {}, ru: {}, en: {} },
  });
  assert.equal(draft.published, false);
  assert.equal(draft.translations.en.content, "");
  assert.equal(sitePageUpsertSchema.safeParse({
    ...draft,
    published: true,
  }).success, false);
  assert.equal(sitePageUpsertSchema.safeParse({
    ...draft,
    published: true,
    translations: {
      ...draft.translations,
      en: { ...draft.translations.en, title: "Shipping", content: "Details" },
    },
  }).success, true);
  assert.equal(sitePageUpsertSchema.safeParse({
    ...draft,
    translations: {
      ...draft.translations,
      en: { ...draft.translations.en, imageUrl: "http://media.example.test/image.jpg" },
    },
  }).success, false);
});

test("admin product update contract accepts full editable fields and ordered image references", () => {
  const input = {
    name: "Oak chair",
    description: "Solid oak",
    price: 25000,
    currency: "USD",
    category: "Seating",
    stock: 4,
    materials: ["Oak", "Linen"],
    colors: ["Natural"],
    images: [
      { id: 8, altText: "Front view" },
      { uploadId: 12, altText: "Side view" },
    ],
  };
  assert.deepEqual(adminProductUpdateSchema.parse(input), input);
  assert.equal(adminProductUpdateSchema.safeParse({}).success, false);
  assert.equal(adminProductUpdateSchema.safeParse({
    ...input,
    images: [{ id: 8 }, { id: 8 }],
  }).success, false);
  assert.equal(adminProductUpdateSchema.safeParse({
    material: "Oak",
    materials: ["Oak"],
  }).success, false);
  assert.equal(adminProductUpdateSchema.safeParse({
    stock: -1,
  }).success, false);
});

test("admin product image upload contract enforces supported image types and bounded files", () => {
  assert.deepEqual(adminProductImageUploadSchema.parse({
    contentType: "image/webp",
    contentLength: 1024,
  }), {
    contentType: "image/webp",
    contentLength: 1024,
  });
  assert.equal(adminProductImageUploadSchema.safeParse({
    contentType: "image/svg+xml",
    contentLength: 100,
  }).success, false);
  assert.equal(adminProductImageUploadSchema.safeParse({
    contentType: "image/jpeg",
    contentLength: 10 * 1024 * 1024 + 1,
  }).success, false);
});

test("RBAC contracts validate staff credentials and resource permission codes", () => {
  const staff = {
    username: "manager-1",
    email: "MANAGER@example.test",
    name: "Manager",
    password: "temporary-password",
    role: "manager",
  };
  assert.deepEqual(adminStaffCreateSchema.parse(staff), {
    ...staff,
    email: "manager@example.test",
  });
  assert.equal(adminStaffCreateSchema.safeParse({ ...staff, password: "short" }).success, false);
  assert.equal(permissionSchema.safeParse("promo.*").success, true);
  assert.equal(permissionSchema.safeParse("store.settings.manage").success, true);
  assert.equal(permissionSchema.safeParse("store.settings.*").success, true);
  assert.equal(permissionSchema.safeParse("store.*.manage").success, false);
  assert.equal(permissionSchema.safeParse("../secrets").success, false);
  assert.equal(rolePermissionsUpdateSchema.safeParse({
    permissions: ["product.read", "product.read"],
  }).success, false);
  assert.deepEqual(
    [apiSpec.admin.staff.method, apiSpec.admin.staff.path],
    ["GET", "/api/admin/staff"],
  );
  assert.deepEqual(
    [apiSpec.rbac.updateRolePermissions.method, apiSpec.rbac.updateRolePermissions.path],
    ["PUT", "/api/rbac/roles/:role/permissions"],
  );
});

test("admin customer contracts validate list queries and customer order shapes", () => {
  assert.deepEqual(
    adminCustomerListQuerySchema.parse({ page: "2", pageSize: "10", search: "member" }),
    { page: 2, pageSize: 10, search: "member" },
  );
  assert.equal(adminCustomerListQuerySchema.safeParse({ pageSize: "101" }).success, false);
  const payload = {
    customers: [{
      id: 42,
      username: "member",
      email: "member@example.com",
      name: "Member",
      createdAt: "2026-01-01T00:00:00.000Z",
      orderCount: 2,
    }],
    total: 1,
    page: 1,
    pageSize: 25,
  };
  assert.deepEqual(adminCustomerListResponseSchema.parse(payload), payload);
  assert.deepEqual(
    adminCustomerOrdersResponseSchema.parse([{
      id: 11,
      status: "Processing",
      total: 2500,
      currency: "USD",
      createdAt: "2026-01-01T00:00:00.000Z",
      items: [{ productId: 8, quantity: 1, price: 2500, currency: "USD" }],
    }]),
    [{
      id: 11,
      status: "Processing",
      total: 2500,
      currency: "USD",
      createdAt: "2026-01-01T00:00:00.000Z",
      items: [{ productId: 8, quantity: 1, price: 2500, currency: "USD" }],
    }],
  );
});

test("admin inventory contracts validate the three inventory response shapes", () => {
  const item = {
    id: 8,
    name: "Chair",
    stock: 2,
    priceCents: 12500,
    currency: "USD",
  };
  const lowStockItem = { ...item, threshold: 5 };
  const outOfStockItem = { id: 9, name: "Lamp", priceCents: 5000, currency: "USD" };

  assert.deepEqual(adminInventoryItemSchema.parse(item), item);
  assert.deepEqual(adminLowStockItemSchema.parse(lowStockItem), lowStockItem);
  assert.deepEqual(adminOutOfStockItemSchema.parse(outOfStockItem), outOfStockItem);
  assert.equal(adminLowStockItemSchema.safeParse({ ...item, threshold: 0 }).success, false);
  assert.deepEqual(
    [
      apiSpec.admin.inventory.path,
      apiSpec.admin.lowStock.path,
      apiSpec.admin.outOfStock.path,
    ],
    [
      "/api/admin/inventory",
      "/api/admin/inventory/low-stock",
      "/api/admin/inventory/out-of-stock",
    ],
  );
});

test("product list contract validates cursor filters and page metadata", () => {
  assert.deepEqual(
    apiSpec.products.list.query.parse({
      cursor: "12",
      category: "Seating",
      search: "oak",
    }),
    { limit: 24, cursor: 12, category: "Seating", search: "oak" },
  );
  assert.equal(apiSpec.products.list.query.safeParse({ cursor: "0" }).success, false);
  assert.equal(apiSpec.products.list.responses[200].safeParse({
    items: [],
    total: 0,
    nextCursor: null,
  }).success, true);
});

test("admin and review list contracts coerce and bound page parameters", () => {
  assert.deepEqual(apiSpec.admin.users.query.parse({
    page: "2",
    pageSize: "10",
  }), { page: 2, pageSize: 10 });
  assert.deepEqual(apiSpec.reviews.list.query.parse({}), {
    page: 1,
    pageSize: 10,
  });
  assert.equal(apiSpec.admin.orders.query.safeParse({ pageSize: "101" }).success, false);
  assert.equal(apiSpec.reviews.list.query.safeParse({ pageSize: "51" }).success, false);
});

test("customer order list contract matches its selected item fields", () => {
  const payload = [{
    id: 1,
    userId: 2,
    total: 2500,
    currency: "USD",
    status: "Processing",
    address: "Test address",
    createdAt: "2026-01-01T00:00:00.000Z",
    items: [{
      id: 3,
      name: "Chair",
      price: 2500,
      currency: "USD",
      quantity: 1,
      image: "/chair.jpg",
    }],
  }];

  assert.deepEqual(apiSpec.orders.list.responses[200].parse(payload), payload);
});

test("latest-review query contract coerces and caps the requested limit", () => {
  assert.deepEqual(apiSpec.reviews.latest.query.parse({ limit: "99" }), { limit: 10 });
  assert.equal(apiSpec.reviews.latest.query.safeParse({ limit: "0" }).success, false);
});

test("order creation contract requires a well-formed idempotency key", () => {
  const headers = { "idempotency-key": "order-request-key-2026-001" };
  assert.deepEqual(apiSpec.orders.create.headers.parse(headers), headers);
  assert.equal(createOrderHeadersSchema.safeParse({}).success, false);
  assert.equal(createOrderHeadersSchema.safeParse({
    "idempotency-key": "short",
  }).success, false);
});

test("external identity credentials accept arbitrary string keys", () => {
  const payload = {
    provider: "google",
    providerId: "provider-id",
    name: "Test Member",
    emailVerified: true,
    credentials: { accessToken: "test-token" },
  };

  assert.deepEqual(externalIdentitySchema.parse(payload), payload);
});

test("registration normalizes a blank optional email to undefined", () => {
  const parsed = registerSchema.parse({
    username: "test-member",
    password: "correct-horse-battery",
    name: "Test Member",
    email: "  ",
  });

  assert.equal(parsed.email, undefined);
});
