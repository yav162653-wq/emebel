import { db } from "../../../db/client";
import { adminOrderSelect } from "../../orders/infrastructure/orders.select";
import type { AdminListQuery, OrderStatus } from "../../../../lib/api-zod/src";
import type {
  AdminOrder,
  AdminOrderListCriteria,
  AdminProduct,
  AdminUser,
  AdminInventoryItem,
  AdminOutOfStockItem,
  ProductCreate,
  ProductUpdate,
} from "../domain/admin.entity";
import type { AdminRepository } from "../domain/admin.repository";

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

interface AdminInventoryProductRecord {
  id: number;
  name: string;
  stock: number;
  price: number;
}

export interface AdminPrismaClient {
  $queryRaw(query: TemplateStringsArray): Promise<InventoryAggregate[]>;
  user: {
    count(): Promise<number>;
    findMany(args: {
      select: { id: true; username: true; name: true; role: true };
      orderBy: { id: "asc" };
      skip: number;
      take: number;
    }): Promise<AdminUser[]>;
  };
  product: {
    create(args: { data: ProductCreate }): Promise<AdminProduct>;
    findMany(args: {
      select: { id: true; name: true; stock: true; price: true };
      where?: { stock: { lte?: number; gt?: number; equals?: number } };
      orderBy?: { stock: "asc" };
    }): Promise<AdminInventoryProductRecord[]>;
    findUnique(args: { where: { id: number } }): Promise<AdminProduct | null>;
    update(args: { where: { id: number }; data: ProductUpdate }): Promise<AdminProduct>;
  };
  order: {
    findMany(args: {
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
  user: {
    count: () => db.user.count(),
    findMany: (args) => db.user.findMany(args),
  },
  product: {
    create: (args) => db.product.create(args),
    findMany: (args) => db.product.findMany(args),
    findUnique: (args) => db.product.findUnique(args),
    update: (args) => db.product.update(args),
  },
  order: {
    findMany: (args) => db.order.findMany(args),
    count: (args) => db.order.count(args),
    aggregate: (args) => db.order.aggregate(args),
    findUnique: (args) => db.order.findUnique(args),
    update: (args) => db.order.update(args),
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
      this.client.user.findMany({
        select: { id: true, username: true, name: true, role: true },
        orderBy: { id: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.client.user.count(),
    ]);

    return { items, total, page, pageSize };
  }

  async getInventory(): Promise<AdminInventoryItem[]> {
    const products = await this.client.product.findMany({
      select: { id: true, name: true, stock: true, price: true },
      orderBy: { stock: "asc" },
    });
    return products.map(({ price, ...product }) => ({
      ...product,
      priceCents: price,
    }));
  }

  async getLowStock(threshold: number): Promise<AdminInventoryItem[]> {
    const products = await this.client.product.findMany({
      select: { id: true, name: true, stock: true, price: true },
      where: { stock: { lte: threshold, gt: 0 } },
      orderBy: { stock: "asc" },
    });
    return products.map(({ price, ...product }) => ({
      ...product,
      priceCents: price,
    }));
  }

  async getOutOfStock(): Promise<AdminOutOfStockItem[]> {
    const products = await this.client.product.findMany({
      select: { id: true, name: true, stock: true, price: true },
      where: { stock: { equals: 0 } },
      orderBy: { stock: "asc" },
    });
    return products.map(({ id, name, price }) => ({
      id,
      name,
      priceCents: price,
    }));
  }

  createProduct(data: ProductCreate) {
    return this.client.product.create({ data });
  }

  async updateProduct(id: number, data: ProductUpdate) {
    const product = await this.client.product.findUnique({ where: { id } });
    if (!product) return null;
    return this.client.product.update({ where: { id }, data });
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
      this.client.order.findMany({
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
