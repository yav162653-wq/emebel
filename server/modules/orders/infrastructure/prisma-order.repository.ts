import { db } from "../../../db/client";
import { fromDatabaseMoney, toDatabaseMoney } from "../../../db/money";
import type { OrderRepository, OrderTransaction } from "../domain/order.repository";
import type {
  AdminOrder,
  Order,
  OrderDetails,
  UserOrder,
} from "../domain/order.entity";
import {
  adminOrderSelect,
  publicOrderSelect,
  userOrderListSelect,
} from "./orders.select";
import type { Prisma } from "@prisma/client";

type PrismaOrderWithItems = Prisma.OrderGetPayload<{ include: { items: true } }>;
type PrismaUserOrder = Prisma.OrderGetPayload<{ select: typeof userOrderListSelect }>;
type PrismaOrderDetails = Prisma.OrderGetPayload<{ select: typeof publicOrderSelect }>;
type PrismaAdminOrder = Prisma.OrderGetPayload<{ select: typeof adminOrderSelect }>;

function mapOrderItems<T extends { price: bigint }>(items: T[]) {
  return items.map(({ price, ...item }) => ({
    ...item,
    price: fromDatabaseMoney(price, "order item price"),
  }));
}

function mapOrderWithItems(order: PrismaOrderWithItems): Order {
  return {
    id: order.id,
    userId: order.userId,
    total: fromDatabaseMoney(order.total, "order total"),
    currency: order.currency,
    status: order.status,
    address: order.address,
    createdAt: order.createdAt,
    idempotencyKey: order.idempotencyKey,
    idempotencyHash: order.idempotencyHash,
    items: mapOrderItems(order.items),
  };
}

function mapUserOrder(order: PrismaUserOrder): UserOrder {
  return {
    id: order.id,
    userId: order.userId,
    total: fromDatabaseMoney(order.total, "order total"),
    currency: order.currency,
    status: order.status,
    address: order.address,
    createdAt: order.createdAt,
    items: mapOrderItems(order.items),
  };
}

function mapOrderDetails(order: PrismaOrderDetails): OrderDetails {
  return {
    id: order.id,
    userId: order.userId,
    total: fromDatabaseMoney(order.total, "order total"),
    currency: order.currency,
    status: order.status,
    address: order.address,
    createdAt: order.createdAt,
    items: mapOrderItems(order.items),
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
    items: mapOrderItems(order.items),
    user: order.user,
  };
}

export class PrismaOrderRepository implements OrderRepository {
  constructor(private readonly client = db) {}

  runTransaction<T>(operation: (transaction: OrderTransaction) => Promise<T>): Promise<T> {
    return this.client.$transaction((tx) =>
      operation({
        findOrderByIdempotencyKey: async (userId, idempotencyKey) => {
          const order = await tx.order.findUnique({
            where: { userId_idempotencyKey: { userId, idempotencyKey } },
            include: { items: true },
          });
          return order ? mapOrderWithItems(order) : null;
        },
        reserveStock: async (productId, quantity) => {
          const result = await tx.product.updateMany({
            where: { id: productId, stock: { gte: quantity } },
            data: { stock: { decrement: quantity } },
          });
          return result.count === 1;
        },
        createOrder: async (userId, input, idempotencyKey, requestHash) => {
          const order = await tx.order.create({
            data: {
              userId,
              total: toDatabaseMoney(input.total, "order total"),
              currency: input.currency,
              address: input.address,
              idempotencyKey,
              idempotencyHash: requestHash,
              status: "Processing",
              items: {
                create: input.items.map((item) => ({
                  productId: item.productId,
                  name: item.name,
                  price: toDatabaseMoney(item.price, "order item price"),
                  currency: item.currency,
                  quantity: item.quantity,
                  image: item.image,
                })),
              },
            },
            include: { items: true },
          });
          return mapOrderWithItems(order);
        },
        clearCart: async (userId) => {
          await tx.cartItem.deleteMany({ where: { userId } });
        },
      }),
    );
  }

  async findByIdempotencyKey(userId: number, idempotencyKey: string) {
    const order = await this.client.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { items: true },
    });
    return order ? mapOrderWithItems(order) : null;
  }

  async findByUserId(userId: number) {
    const orders = await this.client.order.findMany({
      where: { userId },
      select: userOrderListSelect,
      orderBy: { createdAt: "desc" },
    });
    return orders.map(mapUserOrder);
  }

  async findById(userId: number, orderId: number) {
    const order = await this.client.order.findFirst({
      where: { id: orderId, userId },
      select: publicOrderSelect,
    });
    return order ? mapOrderDetails(order) : null;
  }

  async findAll() {
    const orders = await this.client.order.findMany({
      select: adminOrderSelect,
      orderBy: { createdAt: "desc" },
    });
    return orders.map(mapAdminOrder);
  }
}
