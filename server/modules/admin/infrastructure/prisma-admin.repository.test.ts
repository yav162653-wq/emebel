import assert from "node:assert/strict";
import test from "node:test";
import { adminOrderSelect } from "../../orders/infrastructure/orders.select";
import {
  createInventoryAggregateReader,
  PrismaAdminRepository,
  type AdminArchiveTransaction,
  type AdminOrderWhere,
  type AdminPrismaClient,
  type InventoryAggregate,
} from "./prisma-admin.repository";
import type { AdminProduct, ProductCreate } from "../domain/admin.entity";

function createClient() {
  const createdProduct: AdminProduct = {
    id: 8,
    name: "New chair",
    description: "A new chair",
    price: 12500,
    currency: "USD",
    category: "Seating",
    image: "https://example.com/chair.jpg",
    stock: 4,
    material: "Premium Grade",
    warranty: "Lifetime",
    origin: "Studio Crafted",
    assembly: "White Glove",
    colors: [],
  };
  const calls: {
    rawSql?: string;
    inventoryQueries: unknown[];
    productCreateData?: ProductCreate;
    archiveOperations: unknown[];
    orderQuery?: Parameters<AdminPrismaClient["order"]["findMany"]>[0];
    orderCounts: Array<Parameters<AdminPrismaClient["order"]["count"]>[0]>;
  } = { inventoryQueries: [], orderCounts: [], archiveOperations: [] };
  let archiveCount = 1;
  const inventoryProducts = [
    { id: 2, name: "Sold out table", stock: 0, price: 50000, currency: "USD" },
    { id: 3, name: "Low stock chair", stock: 2, price: 15000, currency: "USD" },
    { id: 1, name: "Available lamp", stock: 10, price: 8000, currency: "USD" },
  ];
  const client: AdminPrismaClient = {
    $queryRaw: async (query) => {
      calls.rawSql = query.join("");
      return [{
        productCount: "3",
        totalInventoryValue: "125000",
        lowStock: "1",
        outOfStock: "1",
      }];
    },
    $transaction: async <T>(operation: (tx: AdminArchiveTransaction) => Promise<T>) =>
      operation({
        product: {
          updateMany: async (args) => {
            calls.archiveOperations.push({ operation: "archiveProduct", input: args });
            return { count: archiveCount };
          },
          findFirst: async () => null,
        },
        productImage: {
          deleteMany: async (args) => {
            calls.archiveOperations.push({ operation: "deleteProductImages", input: args });
            return { count: 1 };
          },
          createMany: async () => ({ count: 0 }),
        },
        productImageCleanup: {
          upsert: async (args) => {
            calls.archiveOperations.push({ operation: "upsertProductImageCleanup", input: args });
            return args;
          },
          deleteMany: async () => ({ count: 0 }),
          updateMany: async () => ({ count: 0 }),
        },
        cartItem: {
          deleteMany: async (args) => {
            calls.archiveOperations.push({ operation: "deleteCartItems", input: args });
            return { count: 1 };
          },
        },
        wishlist: {
          deleteMany: async (args) => {
            calls.archiveOperations.push({ operation: "deleteWishlistItems", input: args });
            return { count: 1 };
          },
        },
      }),
    user: {
      count: async () => 4,
      findManyUsers: async () => [],
      findManyCustomers: async () => [],
      findFirst: async () => null,
    },
    product: {
      create: async ({ data }) => {
        calls.productCreateData = data;
        return { ...createdProduct, ...data };
      },
      findMany: async (args) => {
        calls.inventoryQueries.push(args);
        const stockFilter = args.where?.stock;
        return inventoryProducts
          .filter(({ stock }) => {
            if (stockFilter?.equals !== undefined) return stock === stockFilter.equals;
            return (stockFilter?.gt === undefined || stock > stockFilter.gt)
              && (stockFilter?.lte === undefined || stock <= stockFilter.lte);
          })
          .sort((left, right) => left.stock - right.stock);
      },
      findFirst: async () => null,
      update: async () => {
        throw new Error("Unexpected product update");
      },
    },
    order: {
      findManyCustomerOrders: async () => [],
      findManyAdminOrders: async (query) => {
        calls.orderQuery = query;
        return [];
      },
      count: async (query) => {
        calls.orderCounts.push(query);
        if (!query) return 100;
        if (query.where?.OR) return 17;
        switch (query.where?.status) {
          case "Processing": return 20;
          case "Shipped": return 30;
          case "Delivered": return 50;
          default: return 0;
        }
      },
      aggregate: async () => ({ _sum: { total: 5000 } }),
      findUnique: async () => null,
      update: async () => {
        throw new Error("Unexpected order update");
      },
    },
    review: {
      count: async () => 6,
    },
  };
  return {
    client,
    calls,
    setArchiveCount(count: number) {
      archiveCount = count;
    },
  };
}

test("inventory repository selects, filters, sorts, and maps product prices to cents", async () => {
  const { client, calls } = createClient();
  const repository = new PrismaAdminRepository(client);
  const select = { id: true, name: true, stock: true, price: true, currency: true };

  assert.deepEqual(await repository.getInventory(), [
    { id: 2, name: "Sold out table", stock: 0, priceCents: 50000, currency: "USD" },
    { id: 3, name: "Low stock chair", stock: 2, priceCents: 15000, currency: "USD" },
    { id: 1, name: "Available lamp", stock: 10, priceCents: 8000, currency: "USD" },
  ]);
  assert.deepEqual(calls.inventoryQueries[0], {
    select,
    where: { archivedAt: null },
    orderBy: { stock: "asc" },
  });

  assert.deepEqual(await repository.getLowStock(5), [
    { id: 3, name: "Low stock chair", stock: 2, priceCents: 15000, currency: "USD" },
  ]);
  assert.deepEqual(calls.inventoryQueries[1], {
    select,
    where: { archivedAt: null, stock: { lte: 5, gt: 0 } },
    orderBy: { stock: "asc" },
  });

  assert.deepEqual(await repository.getOutOfStock(), [
    { id: 2, name: "Sold out table", priceCents: 50000, currency: "USD" },
  ]);
  assert.deepEqual(calls.inventoryQueries[2], {
    select,
    where: { archivedAt: null, stock: { equals: 0 } },
    orderBy: { stock: "asc" },
  });
});

test("product creation persists the domain product fields through Prisma", async () => {
  const { client, calls } = createClient();
  const repository = new PrismaAdminRepository(client);
  const data: ProductCreate = {
    name: "New chair",
    description: "A new chair",
    price: 12500,
    currency: "USD",
    category: "Seating",
    image: "https://example.com/chair.jpg",
    stock: 4,
  };

  assert.deepEqual(await repository.createProduct(data), {
    id: 8,
    ...data,
    material: "Premium Grade",
    warranty: "Lifetime",
    origin: "Studio Crafted",
    assembly: "White Glove",
    colors: [],
  });
  assert.deepEqual(calls.productCreateData, data);
});

test("inventory aggregate uses numeric price-times-stock SQL and returns parsed stats", async () => {
  const { client, calls } = createClient();
  const repository = new PrismaAdminRepository(client);

  assert.deepEqual(await repository.getStats(), {
    productCount: 3,
    userCount: 4,
    orderCount: 100,
    reviewCount: 6,
    totalInventoryValue: 125000,
    lowStock: 1,
    outOfStock: 1,
  });
  assert.match(calls.rawSql ?? "", /SUM\(price::numeric \* stock::numeric\)/);
  assert.match(calls.rawSql ?? "", /WHERE "archivedAt" IS NULL/);
  assert.match(calls.rawSql ?? "", /stock > 0 AND stock <= 5/);
  assert.match(calls.rawSql ?? "", /stock = 0/);
});

test("product archiving is transactional and clears cart and wishlist references", async () => {
  const { client, calls } = createClient();
  const repository = new PrismaAdminRepository(client);

  assert.equal(await repository.archiveProduct(9), true);
  const [archiveOperation, deleteCartOperation, deleteWishlistOperation] =
    calls.archiveOperations as Array<{
      operation: string;
      input: { where?: unknown; data?: { archivedAt: Date } };
    }>;
  assert.deepEqual(archiveOperation?.input.where, { id: 9, archivedAt: null });
  assert.ok(archiveOperation?.input.data?.archivedAt instanceof Date);
  assert.deepEqual(deleteCartOperation, {
    operation: "deleteCartItems",
    input: { where: { productId: 9 } },
  });
  assert.deepEqual(deleteWishlistOperation, {
    operation: "deleteWishlistItems",
    input: { where: { productId: 9 } },
  });
});

test("product archive does not remove references when the product was already archived", async () => {
  const { client, calls, setArchiveCount } = createClient();
  const repository = new PrismaAdminRepository(client);
  setArchiveCount(0);

  assert.equal(await repository.archiveProduct(9), false);
  assert.equal(calls.archiveOperations.length, 1);
});

test("inventory aggregate reader rejects unsafe values and missing rows", async () => {
  const unsafeReader = createInventoryAggregateReader(async () => [{
    productCount: "9007199254740992",
    totalInventoryValue: "0",
    lowStock: "0",
    outOfStock: "0",
  }]);
  const emptyReader = createInventoryAggregateReader(async () => []);

  await assert.rejects(() => unsafeReader(), RangeError);
  await assert.rejects(() => emptyReader(), /returned no result/);
});

test("order queries retain filter, stable pagination, admin select, and global summary", async () => {
  const { client, calls } = createClient();
  const repository = new PrismaAdminRepository(client);
  const result = await repository.getAllOrders({
    page: 2,
    pageSize: 10,
    status: "Shipped",
    search: "SP-00011",
    orderId: 11,
  });

  const expectedWhere: AdminOrderWhere = {
    status: "Shipped",
    OR: [
      { user: { is: { name: { contains: "SP-00011", mode: "insensitive" } } } },
      { user: { is: { username: { contains: "SP-00011", mode: "insensitive" } } } },
      { id: 11 },
    ],
  };
  assert.deepEqual(calls.orderQuery?.where, expectedWhere);
  assert.strictEqual(calls.orderQuery?.select, adminOrderSelect);
  assert.deepEqual(calls.orderQuery?.orderBy, [
    { createdAt: "desc" },
    { id: "desc" },
  ]);
  assert.equal(calls.orderQuery?.skip, 10);
  assert.equal(calls.orderQuery?.take, 10);
  assert.deepEqual(calls.orderCounts, [
    { where: expectedWhere },
    undefined,
    { where: { status: "Processing" } },
    { where: { status: "Shipped" } },
    { where: { status: "Delivered" } },
  ]);
  assert.deepEqual(result, {
    items: [],
    total: 17,
    page: 2,
    pageSize: 10,
    summary: {
      orderCount: 100,
      totalRevenue: 5000,
      processingCount: 20,
      shippedCount: 30,
      deliveredCount: 50,
    },
  });
});
