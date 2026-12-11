import { db } from "../../../db/client";
import { fromDatabaseMoney, toDatabaseMoney } from "../../../db/money";
import { env } from "../../../config/env";
import { getFinalProductImageKey } from "../../product-media/domain/product-media.entity";
import type {
  ProductImageUploadIntent,
} from "../../product-media/domain/product-media.entity";
import {
  mapStoredProductImages,
  resolveProductImageUrl,
} from "../../product-media/infrastructure/product-image-url";
import { ConflictError, ValidationError } from "../../../utils/errors";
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
  ProductUpdateResult,
} from "../domain/admin.entity";
import type { AdminRepository } from "../domain/admin.repository";
import type { Prisma } from "@prisma/client";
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

const adminProductInclude = {
  images: { orderBy: { position: "asc" as const } },
} as const;

type PrismaAdminProduct = Prisma.ProductGetPayload<{ include: typeof adminProductInclude }>;
type PrismaProductImageUpload = Prisma.ProductImageUploadGetPayload<Record<string, never>>;

interface AdminCustomerRecord {
  id: number;
  username: string | null;
  email: string | null;
  name: string;
  createdAt: Date;
  _count: { orders: number };
}

function mapProductImageUpload(
  upload: PrismaProductImageUpload,
): ProductImageUploadIntent {
  return {
    id: upload.id,
    productId: upload.productId,
    storageKey: upload.storageKey,
    contentType: upload.contentType,
    contentLength: upload.contentLength,
    expiresAt: upload.expiresAt,
    consumedAt: upload.consumedAt,
  };
}

function getProductChanges(
  input: ProductUpdate,
  before: AdminProduct,
  after: AdminProduct,
): ProductUpdateResult["changes"] {
  const changes: ProductUpdateResult["changes"] = {};
  const addChange = (field: string, previous: unknown, next: unknown) => {
    if (JSON.stringify(previous) !== JSON.stringify(next)) {
      changes[field] = { before: previous, after: next };
    }
  };
  if (input.name !== undefined) addChange("name", before.name, after.name);
  if (input.description !== undefined) addChange("description", before.description, after.description);
  if (input.price !== undefined) addChange("price", before.price, after.price);
  if (input.currency !== undefined) addChange("currency", before.currency, after.currency);
  if (input.category !== undefined) addChange("category", before.category, after.category);
  if (input.stock !== undefined) addChange("stock", before.stock, after.stock);
  if (input.material !== undefined || input.materials !== undefined) {
    addChange("materials", before.materials, after.materials);
  }
  if (input.warranty !== undefined) addChange("warranty", before.warranty, after.warranty);
  if (input.origin !== undefined) addChange("origin", before.origin, after.origin);
  if (input.assembly !== undefined) addChange("assembly", before.assembly, after.assembly);
  if (input.colors !== undefined) addChange("colors", before.colors, after.colors);
  if (input.images !== undefined) {
    const imageValues = (images: AdminProduct["images"]) =>
      images.map(({ url, altText, position }) => ({ url, altText, position }));
    addChange("images", imageValues(before.images), imageValues(after.images));
  }
  return changes;
}

type AdminCustomerOrderRecord = AdminCustomerOrder;
type PrismaCustomerOrder = Prisma.OrderGetPayload<{ select: typeof adminCustomerOrderSelect }>;
type PrismaAdminOrder = Prisma.OrderGetPayload<{ select: typeof adminOrderSelect }>;

function mapAdminProduct({
  price,
  currency,
  archivedAt,
  images: storedImages,
  ...product
}: PrismaAdminProduct): AdminProduct {
  void archivedAt;
  const images = mapStoredProductImages(
    storedImages,
    env.PRODUCT_MEDIA_BASE_URL,
    env.PRODUCT_MEDIA_DELIVERY_MODE,
  );
  const materials = product.materials.length > 0
    ? product.materials
    : product.material
      ? [product.material]
      : [];
  return {
    ...product,
    image: images[0]?.url ?? product.image,
    material: materials[0] ?? "",
    materials,
    images,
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
    findFirst(args: {
      where: { id: number; archivedAt: null };
      include: typeof adminProductInclude;
    }): Promise<PrismaAdminProduct | null>;
    update(args: {
      where: { id: number };
      data: Prisma.ProductUpdateInput;
      include: typeof adminProductInclude;
    }): Promise<PrismaAdminProduct>;
  };
  productImage: {
    deleteMany(args: { where: { productId: number } }): Promise<unknown>;
    createMany(args: { data: Prisma.ProductImageCreateManyInput[] }): Promise<unknown>;
  };
  productImageUpload: {
    create(args: { data: Prisma.ProductImageUploadCreateManyInput }): Promise<PrismaProductImageUpload>;
    findMany(args: {
      where: {
        id: { in: number[] };
        productId: number;
        consumedAt: null;
        expiresAt: { gt: Date };
      };
    }): Promise<PrismaProductImageUpload[]>;
    updateMany(args: {
      where: { id: { in: number[] }; productId: number; consumedAt: null };
      data: { consumedAt: Date };
    }): Promise<{ count: number }>;
  };
  productImageCleanup: {
    upsert(args: {
      where: { storageKey: string };
      create: {
        productId: number;
        uploadId?: number;
        storageKey: string;
        nextAttemptAt: Date;
      };
      update: { nextAttemptAt: Date; uploadId?: number | null };
    }): Promise<unknown>;
    deleteMany(args: { where: { storageKey: { in: string[] } } }): Promise<unknown>;
    updateMany(args: {
      where: { uploadId: number };
      data: { nextAttemptAt: Date };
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
  };
  productImageUpload: {
    findMany(args: {
      where: {
        id: { in: number[] };
        productId: number;
        consumedAt: null;
        expiresAt: { gt: Date };
      };
    }): Promise<PrismaProductImageUpload[]>;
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
      findFirst: (args) => tx.product.findFirst(args),
      update: (args) => tx.product.update(args),
    },
    productImage: {
      deleteMany: (args) => tx.productImage.deleteMany(args),
      createMany: (args) => tx.productImage.createMany(args),
    },
    productImageUpload: {
      create: (args) => tx.productImageUpload.create(args),
      findMany: (args) => tx.productImageUpload.findMany(args),
      updateMany: (args) => tx.productImageUpload.updateMany(args),
    },
    productImageCleanup: {
      upsert: (args) => tx.productImageCleanup.upsert(args),
      deleteMany: (args) => tx.productImageCleanup.deleteMany(args),
      updateMany: (args) => tx.productImageCleanup.updateMany(args),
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
      data: {
        ...data,
        materials: [data.material ?? "Premium Grade"],
        price: toDatabaseMoney(data.price, "product.price"),
        images: {
          create: {
            sourceUrl: data.image,
            altText: data.name,
            position: 0,
          },
        },
      },
      include: adminProductInclude,
    })),
    findMany: async (args) => {
      const products = await db.product.findMany(args);
      return products.map(({ price, ...product }) => ({
        ...product,
        price: fromDatabaseMoney(price, "product.price"),
      }));
    },
    findFirst: async (args) => {
      const product = await db.product.findFirst({
        ...args,
        include: adminProductInclude,
      });
      return product ? mapAdminProduct(product) : null;
    },
  },
  productImageUpload: {
    findMany: (args) => db.productImageUpload.findMany(args),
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

  async createProductImageUpload(input: {
    productId: number;
    storageKey: string;
    contentType: string;
    contentLength: number;
    expiresAt: Date;
  }) {
    return this.client.$transaction(async (tx) => {
      const product = await tx.product.findFirst({
        where: { id: input.productId, archivedAt: null },
        include: adminProductInclude,
      });
      if (!product) return null;
      const upload = await tx.productImageUpload.create({ data: input });
      await Promise.all([
        tx.productImageCleanup.upsert({
          where: { storageKey: upload.storageKey },
          create: {
            productId: upload.productId,
            uploadId: upload.id,
            storageKey: upload.storageKey,
            nextAttemptAt: upload.expiresAt,
          },
          update: { uploadId: upload.id, nextAttemptAt: upload.expiresAt },
        }),
        tx.productImageCleanup.upsert({
          where: { storageKey: getFinalProductImageKey(upload.storageKey) },
          create: {
            productId: upload.productId,
            storageKey: getFinalProductImageKey(upload.storageKey),
            nextAttemptAt: new Date(upload.expiresAt.getTime() + 60 * 60 * 1000),
          },
          update: {
            uploadId: null,
            nextAttemptAt: new Date(upload.expiresAt.getTime() + 60 * 60 * 1000),
          },
        }),
      ]);
      return mapProductImageUpload(upload);
    });
  }

  async findProductImageUploads(id: number, uploadIds: number[]) {
    if (uploadIds.length === 0) return [];
    const uploads = await this.client.productImageUpload.findMany({
      where: {
        id: { in: uploadIds },
        productId: id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
    return uploads.map(mapProductImageUpload);
  }

  async updateProduct(id: number, data: ProductUpdate): Promise<ProductUpdateResult | null> {
    return this.client.$transaction(async (tx) => {
      const current = await tx.product.findFirst({
        where: { id, archivedAt: null },
        include: adminProductInclude,
      });
      if (!current) return null;
      const before = mapAdminProduct(current);
      const updateData: Prisma.ProductUpdateInput = {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.price !== undefined
          ? { price: toDatabaseMoney(data.price, "product.price") }
          : {}),
        ...(data.currency !== undefined ? { currency: data.currency } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.stock !== undefined ? { stock: data.stock } : {}),
        ...(data.material !== undefined
          ? { material: data.material, materials: [data.material] }
          : {}),
        ...(data.materials !== undefined
          ? { material: data.materials[0] ?? "", materials: data.materials }
          : {}),
        ...(data.warranty !== undefined ? { warranty: data.warranty } : {}),
        ...(data.origin !== undefined ? { origin: data.origin } : {}),
        ...(data.assembly !== undefined ? { assembly: data.assembly } : {}),
        ...(data.colors !== undefined ? { colors: data.colors } : {}),
      };

      if (data.images !== undefined) {
        const uploadIds = data.images.flatMap((image) =>
          "uploadId" in image ? [image.uploadId] : [],
        );
        const uploads = uploadIds.length === 0
          ? []
          : await tx.productImageUpload.findMany({
              where: {
                id: { in: uploadIds },
                productId: id,
                consumedAt: null,
                expiresAt: { gt: new Date() },
              },
            });
        if (uploads.length !== uploadIds.length) {
          throw new ConflictError("One or more product image uploads changed; retry the update");
        }
        const currentImagesById = new Map(current.images.map((image) => [image.id, image]));
        const uploadsById = new Map(uploads.map((upload) => [upload.id, upload]));
        const normalizedImages = data.images.map((reference, position) => {
          if ("id" in reference) {
            const existing = currentImagesById.get(reference.id);
            if (!existing) throw new ValidationError("Product image does not belong to this product");
            return {
              id: existing.id,
              storageKey: existing.storageKey,
              sourceUrl: existing.sourceUrl,
              altText: reference.altText ?? existing.altText,
              position,
              url: resolveProductImageUrl(
                existing,
                env.PRODUCT_MEDIA_BASE_URL,
                env.PRODUCT_MEDIA_DELIVERY_MODE,
              ),
            };
          }
          const upload = uploadsById.get(reference.uploadId);
          if (!upload) throw new ConflictError("Product image upload is no longer available");
          const storageKey = getFinalProductImageKey(upload.storageKey);
          return {
            uploadId: upload.id,
            storageKey,
            sourceUrl: null,
            altText: reference.altText ?? current.name,
            position,
            url: resolveProductImageUrl(
              { storageKey, sourceUrl: null },
              env.PRODUCT_MEDIA_BASE_URL,
              env.PRODUCT_MEDIA_DELIVERY_MODE,
            ),
          };
        });
        const retainedStorageKeys = new Set(
          normalizedImages.flatMap((image) => image.storageKey ? [image.storageKey] : []),
        );
        const removedStorageKeys = current.images.flatMap((image) =>
          image.storageKey && !retainedStorageKeys.has(image.storageKey) ? [image.storageKey] : [],
        );
        const newFinalKeys = normalizedImages.flatMap((image) =>
          "uploadId" in image && image.storageKey ? [image.storageKey] : [],
        );
        const now = new Date();

        for (const storageKey of removedStorageKeys) {
          await tx.productImageCleanup.upsert({
            where: { storageKey },
            create: { productId: id, storageKey, nextAttemptAt: now },
            update: { uploadId: null, nextAttemptAt: now },
          });
        }
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({
          data: normalizedImages.map(({ storageKey, sourceUrl, altText, position }) => ({
            productId: id,
            storageKey,
            sourceUrl,
            altText,
            position,
          })),
        });
        if (uploadIds.length > 0) {
          const consumed = await tx.productImageUpload.updateMany({
            where: { id: { in: uploadIds }, productId: id, consumedAt: null },
            data: { consumedAt: now },
          });
          if (consumed.count !== uploadIds.length) {
            throw new ConflictError("One or more product image uploads changed; retry the update");
          }
          for (const uploadId of uploadIds) {
            await tx.productImageCleanup.updateMany({
              where: { uploadId },
              data: { nextAttemptAt: now },
            });
          }
        }
        if (newFinalKeys.length > 0) {
          await tx.productImageCleanup.deleteMany({
            where: { storageKey: { in: newFinalKeys } },
          });
        }
        updateData.image = normalizedImages[0]!.url;
      }

      const updated = await tx.product.update({
        where: { id },
        data: updateData,
        include: adminProductInclude,
      });
      const product = mapAdminProduct(updated);
      return { product, changes: getProductChanges(data, before, product) };
    });
  }

  archiveProduct(id: number): Promise<boolean> {
    return this.client.$transaction(async (tx) => {
      const current = await tx.product.findFirst({
        where: { id, archivedAt: null },
        include: adminProductInclude,
      });
      const result = await tx.product.updateMany({
        where: { id, archivedAt: null },
        data: { archivedAt: new Date() },
      });
      if (result.count === 0) return false;
      const now = new Date();
      for (const image of current?.images ?? []) {
        if (image.storageKey) {
          await tx.productImageCleanup.upsert({
            where: { storageKey: image.storageKey },
            create: { productId: id, storageKey: image.storageKey, nextAttemptAt: now },
            update: { uploadId: null, nextAttemptAt: now },
          });
        }
      }
      await Promise.all([
        tx.cartItem.deleteMany({ where: { productId: id } }),
        tx.wishlist.deleteMany({ where: { productId: id } }),
        tx.productImage.deleteMany({ where: { productId: id } }),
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
