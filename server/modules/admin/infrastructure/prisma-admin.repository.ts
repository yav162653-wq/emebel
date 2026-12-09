import { db } from "../../../db/client";
import { fromDatabaseMoney, toDatabaseMoney } from "../../../db/money";
import { adminOrderSelect } from "../../orders/infrastructure/orders.select";
import type {
  AdminCustomerListQuery,
  AdminListQuery,
  OrderStatus,
} from "../../../../lib/api-zod/src";
import type {
  AdminOrder,
  AdminOrderListCriteria,
  AdminProduct,
  AdminUser,
  AdminInventoryItem,
  AdminOutOfStockItem,
  AdminCustomerOrder,
  ProductCreate,
  ProductUpdate,
} from "../domain/admin.entity";
import type { AdminRepository } from "../domain/admin.repository";
import type { Prisma, Product as PrismaProduct } from "@prisma/client";
import { parseCurrencyCode } from "../../../../shared/currency";

type AdminCustomerWhere = {
  id?: number;
  role: "user";
  OR?: Array<
    | { name: { contains: string; mode: "insensitive" } }
    | { email: { contains: string; mode: "insensitive" } }
    | { username: { contains: string; mode: "insensitive" } }
  >;
};

const adminCustomerSelect = {
  id: true,
  username: true,
  email: true,
  name: true,
  createdAt: true,
  _count: { select: { orders: true } },
} as const;

const adminCustomerOrderSelect = {
  id: true,
  status: true,
  total: true,
  currency: true,
  createdAt: true,
  items: { select: { productId: true, quantity: true, price: true, currency: true } },
} as const;

interface AdminCustomerRecord {
  id: number;
  username: string | null;
  email: string | null;
  name: string;
  createdAt: Date;
  _count: { orders: number };
}

type AdminCustomerOrderRecord = AdminCustomerOrder;
type PrismaCustomerOrder = Prisma.OrderGetPayload<{ select: typeof adminCustomerOrderSelect }>;
type PrismaAdminOrder = Prisma.OrderGetPayload<{ select: typeof adminOrderSelect }>;

function mapAdminProduct({
  price,
  currency,
  archivedAt,
  ...product
}: PrismaProduct): AdminProduct {
  void archivedAt;
  return {
    ...product,
    price: fromDatabaseMoney(price, "product.price"),
    currency: parseCurrencyCode(currency),
  };
}

function mapCustomerOrder(order: PrismaCustomerOrder): AdminCustomerOrderRecord {
  return {
    id: order.id,
    status: order.status,
    total: fromDatabaseMoney(order.total, "order total"),
    currency: order.currency,
    createdAt: order.createdAt,
    items: order.items.map(({ price, ...item }) => ({
      ...item,
      price: fromDatabaseMoney(price, "order item price"),
    })),
  };
}

function mapAdminOrder(order: PrismaAdminOrder): AdminOrder {
  return {
    id: order.id,
    userId: order.userId,
    total: fromDatabaseMoney(order.total, "order total"),
    currency: order.currency,
    status: order.status,
    address: order.address,
    createdAt: order.createdAt,
    items: order.items.map(({ price, ...item }) => ({
      ...item,
      price: fromDatabaseMoney(price, "order item price"),
    })),
    user: order.user,
  };
}

export type InventoryAggregate = {
  productCount: string;
  totalInventoryValue: string;
  lowStock: string;
  outOfStock: string;
};

type InventoryAggregateQuery = () => Promise<InventoryAggregate[]>;

export interface AdminOrderWhere {
  status?: string;
  OR?: Array<
    | { user: { is: { name: { contains: string; mode: "insensitive" } } } }
    | { user: { is: { username: { contains: string; mode: "insensitive" } } } }
    | { id: number }
  >;
}

export interface AdminArchiveTransaction {
  product: {
    updateMany(args: {
      where: { id: number; archivedAt: null };
      data: { archivedAt: Date };
    }): Promise<{ count: number }>;
  };
  cartItem: {
    deleteMany(args: { where: { productId: number } }): Promise<unknown>;
  };
  wishlist: {
    deleteMany(args: { where: { productId: number } }): Promise<unknown>;
  };
}

interface AdminInventoryProductRecord {
  id: number;
  name: string;
  stock: number;
  price: number;
  currency: string;
}

export interface AdminPrismaClient {
  $queryRaw(query: TemplateStringsArray): Promise<InventoryAggregate[]>;
  $transaction<T>(operation: (tx: AdminArchiveTransaction) => Promise<T>): Promise<T>;
  user: {
    count(args?: { where?: AdminCustomerWhere }): Promise<number>;
    findManyUsers(args: {
      select: { id: true; username: true; name: true; role: true };
      orderBy: { id: "asc" };
      skip: number;
      take: number;
    }): Promise<AdminUser[]>;
    findManyCustomers(args: {
      where: AdminCustomerWhere;
      select: typeof adminCustomerSelect;
      orderBy: { createdAt: "desc" };
      skip: number;
      take: number;
    }): Promise<AdminCustomerRecord[]>;
    findFirst(args: {
      where: { id: number; role: "user" };
      select: typeof adminCustomerSelect;
    }): Promise<AdminCustomerRecord | null>;
  };
  product: {
    create(args: { data: ProductCreate }): Promise<AdminProduct>;
    findMany(args: {
      select: { id: true; name: true; stock: true; price: true; currency: true };
      where?: {
        archivedAt?: null;
        stock?: { lte?: number; gt?: number; equals?: number };
      };
      orderBy?: { stock: "asc" };
    }): Promise<AdminInventoryProductRecord[]>;
    findFirst(args: { where: { id: number; archivedAt: null } }): Promise<AdminProduct | null>;
    update(args: { where: { id: number }; data: ProductUpdate }): Promise<AdminProduct>;
  };
  order: {
    findManyCustomerOrders(args: {
      where: { userId: number };
      select: typeof adminCustomerOrderSelect;
      orderBy: { createdAt: "desc" };
    }): Promise<AdminCustomerOrderRecord[]>;
    findManyAdminOrders(args: {
      where: AdminOrderWhere;
      select: typeof adminOrderSelect;
      orderBy: Array<{ createdAt: "desc" } | { id: "desc" }>;
      skip: number;
      take: number;
    }): Promise<AdminOrder[]>;
    count(args?: { where?: AdminOrderWhere }): Promise<number>;
    aggregate(args: { _sum: { total: true } }): Promise<{ _sum: { total: number | null } }>;
    findUnique(args: { where: { id: number } }): Promise<{ id: number } | null>;
    update(args: {
      where: { id: number };
      data: { status: OrderStatus };
      select: typeof adminOrderSelect;
    }): Promise<AdminOrder>;
  };
  review: {
    count(): Promise<number>;
  };
}

const defaultClient: AdminPrismaClient = {
  $queryRaw: (query) => db.$queryRaw<InventoryAggregate[]>(query),
  $transaction: (operation) => db.$transaction((tx) => operation({
    product: {
      updateMany: (args) => tx.product.updateMany(args),
    },
    cartItem: {
      deleteMany: (args) => tx.cartItem.deleteMany(args),
    },
    wishlist: {
      deleteMany: (args) => tx.wishlist.deleteMany(args),
    },
  })),
  user: {
    count: (args) => db.user.count(args),
    findManyUsers: (args) => db.user.findMany(args),
    findManyCustomers: (args) => db.user.findMany(args),
    findFirst: (args) => db.user.findFirst(args),
  },
  product: {
    create: async ({ data }) => mapAdminProduct(await db.product.create({
      data: { ...data, price: toDatabaseMoney(data.price, "product.price") },
    })),
    findMany: async (args) => {
      const products = await db.product.findMany(args);
      return products.map(({ price, ...product }) => ({
        ...product,
        price: fromDatabaseMoney(price, "product.price"),
      }));
    },
    findFirst: async (args) => {
      const product = await db.product.findFirst(args);
      return product ? mapAdminProduct(product) : null;
    },
    update: async ({ where, data }) => {
      const product = await db.product.update({
        where,
        data: {
          ...data,
          ...(data.price !== undefined
            ? { price: toDatabaseMoney(data.price, "product.price") }
            : {}),
        },
      });
      return mapAdminProduct(product);
    },
  },
  order: {
    findManyCustomerOrders: async (args) => {
      const orders = await db.order.findMany(args);
      return orders.map(mapCustomerOrder);
    },
    findManyAdminOrders: async (args) => {
      const orders = await db.order.findMany(args);
      return orders.map(mapAdminOrder);
    },
    count: (args) => db.order.count(args),
    aggregate: async (args) => {
      const result = await db.order.aggregate(args);
      return {
        _sum: {
          total: result._sum.total === null
            ? null
            : fromDatabaseMoney(result._sum.total, "order total"),
        },
      };
    },
    findUnique: (args) => db.order.findUnique(args),
    update: async (args) => mapAdminOrder(await db.order.update(args)),
  },
  review: {
    count: () => db.review.count(),
  },
};

function parseAggregateInteger(value: string, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new RangeError(`Inventory aggregate ${field} is outside the safe integer range`);
  }
  return parsed;
}

export function createInventoryAggregateReader(query: InventoryAggregateQuery) {
  return async function readInventoryAggregate() {
    const [row] = await query();
    if (!row) throw new Error("Inventory aggregate query returned no result");

    return {
      productCount: parseAggregateInteger(row.productCount, "productCount"),
      totalInventoryValue: parseAggregateInteger(row.totalInventoryValue, "totalInventoryValue"),
      lowStock: parseAggregateInteger(row.lowStock, "lowStock"),
      outOfStock: parseAggregateInteger(row.outOfStock, "outOfStock"),
    };
  };
}

export class PrismaAdminRepository implements AdminRepository {
  constructor(private readonly client: AdminPrismaClient = defaultClient) {}

  async getStats() {
    const readInventoryAggregate = createInventoryAggregateReader(() =>
      this.client.$queryRaw`
        SELECT
          COUNT(*)::text AS "productCount",
          COALESCE(SUM(price::numeric * stock::numeric), 0)::text AS "totalInventoryValue",
          COUNT(*) FILTER (WHERE stock > 0 AND stock <= 5)::text AS "lowStock",
          COUNT(*) FILTER (WHERE stock = 0)::text AS "outOfStock"
        FROM "products"
        WHERE "archivedAt" IS NULL
      `,
    );
    const [inventory, userCount, orderCount, reviewCount] = await Promise.all([
      readInventoryAggregate(),
      this.client.user.count(),
      this.client.order.count(),
      this.client.review.count(),
    ]);

    return {
      productCount: inventory.productCount,
      userCount,
      orderCount,
      reviewCount,
      totalInventoryValue: inventory.totalInventoryValue,
      lowStock: inventory.lowStock,
      outOfStock: inventory.outOfStock,
    };
  }

  async getUsers({ page, pageSize }: AdminListQuery) {
    const [items, total] = await Promise.all([
      this.client.user.findManyUsers({
        select: { id: true, username: true, name: true, role: true },
        orderBy: { id: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.client.user.count(),
    ]);

    return { items, total, page, pageSize };
  }

  async findCustomers({ page, pageSize, search }: AdminCustomerListQuery) {
    const where: AdminCustomerWhere = {
      role: "user",
      ...(search ? {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { username: { contains: search, mode: "insensitive" } },
        ],
      } : {}),
    };
    const customers = await this.client.user.findManyCustomers({
      where,
      select: adminCustomerSelect,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return customers.map(({ _count, ...customer }) => ({
      ...customer,
      orderCount: _count.orders,
    }));
  }

  countCustomers({ search }: AdminCustomerListQuery) {
    const where: AdminCustomerWhere = {
      role: "user",
      ...(search ? {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { username: { contains: search, mode: "insensitive" } },
        ],
      } : {}),
    };
    return this.client.user.count({ where });
  }

  async findCustomerById(id: number) {
    const customer = await this.client.user.findFirst({
      where: { id, role: "user" },
      select: adminCustomerSelect,
    });
    if (!customer) return null;
    const { _count, ...record } = customer;
    return { ...record, orderCount: _count.orders };
  }

  findCustomerOrders(id: number) {
    return this.client.order.findManyCustomerOrders({
      where: { userId: id },
      select: adminCustomerOrderSelect,
      orderBy: { createdAt: "desc" },
    });
  }

  async getInventory(): Promise<AdminInventoryItem[]> {
    const products = await this.client.product.findMany({
      select: { id: true, name: true, stock: true, price: true, currency: true },
      where: { archivedAt: null },
      orderBy: { stock: "asc" },
    });
    return products.map(({ price, ...product }) => ({
      ...product,
      priceCents: price,
    }));
  }

  async getLowStock(threshold: number): Promise<AdminInventoryItem[]> {
    const products = await this.client.product.findMany({
      select: { id: true, name: true, stock: true, price: true, currency: true },
      where: { archivedAt: null, stock: { lte: threshold, gt: 0 } },
      orderBy: { stock: "asc" },
    });
    return products.map(({ price, ...product }) => ({
      ...product,
      priceCents: price,
    }));
  }

  async getOutOfStock(): Promise<AdminOutOfStockItem[]> {
    const products = await this.client.product.findMany({
      select: { id: true, name: true, stock: true, price: true, currency: true },
      where: { archivedAt: null, stock: { equals: 0 } },
      orderBy: { stock: "asc" },
    });
    return products.map(({ id, name, price, currency }) => ({
      id,
      name,
      priceCents: price,
      currency,
    }));
  }

  createProduct(data: ProductCreate) {
    return this.client.product.create({ data });
  }

  async updateProduct(id: number, data: ProductUpdate) {
    const product = await this.client.product.findFirst({
      where: { id, archivedAt: null },
    });
    if (!product) return null;
    return this.client.product.update({ where: { id }, data });
  }

  archiveProduct(id: number): Promise<boolean> {
    return this.client.$transaction(async (tx) => {
      const result = await tx.product.updateMany({
        where: { id, archivedAt: null },
        data: { archivedAt: new Date() },
      });
      if (result.count === 0) return false;
      await Promise.all([
        tx.cartItem.deleteMany({ where: { productId: id } }),
        tx.wishlist.deleteMany({ where: { productId: id } }),
      ]);
      return true;
    });
  }

  async getAllOrders({ page, pageSize, status, search, orderId }: AdminOrderListCriteria) {
    const where = {
      ...(status ? { status } : {}),
      ...(search ? {
        OR: [
          { user: { is: { name: { contains: search, mode: "insensitive" as const } } } },
          { user: { is: { username: { contains: search, mode: "insensitive" as const } } } },
          ...(orderId && Number.isSafeInteger(orderId) ? [{ id: orderId }] : []),
        ],
      } : {}),
    };
    const [
      items,
      total,
      orderCount,
      revenue,
      processingCount,
      shippedCount,
      deliveredCount,
    ] = await Promise.all([
      this.client.order.findManyAdminOrders({
        where,
        select: adminOrderSelect,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.client.order.count({ where }),
      this.client.order.count(),
      this.client.order.aggregate({ _sum: { total: true } }),
      this.client.order.count({ where: { status: "Processing" } }),
      this.client.order.count({ where: { status: "Shipped" } }),
      this.client.order.count({ where: { status: "Delivered" } }),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      summary: {
        orderCount,
        totalRevenue: revenue._sum.total ?? 0,
        processingCount,
        shippedCount,
        deliveredCount,
      },
    };
  }

  async updateOrderStatus(id: number, status: OrderStatus) {
    const order = await this.client.order.findUnique({ where: { id } });
    if (!order) return null;
    return this.client.order.update({
      where: { id },
      data: { status },
      select: adminOrderSelect,
    });
  }
}
