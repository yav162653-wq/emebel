import { db } from "../../../db/client";
import type { OrderRepository, OrderTransaction } from "../domain/order.repository";
import {
  adminOrderSelect,
  publicOrderSelect,
  userOrderListSelect,
} from "./orders.select";

export class PrismaOrderRepository implements OrderRepository {
  constructor(private readonly client = db) {}

  runTransaction<T>(operation: (transaction: OrderTransaction) => Promise<T>): Promise<T> {
    return this.client.$transaction((tx) =>
      operation({
        findOrderByIdempotencyKey: (userId, idempotencyKey) =>
          tx.order.findUnique({
            where: { userId_idempotencyKey: { userId, idempotencyKey } },
            include: { items: true },
          }),
        reserveStock: async (productId, quantity) => {
          const result = await tx.product.updateMany({
            where: { id: productId, stock: { gte: quantity } },
            data: { stock: { decrement: quantity } },
          });
          return result.count === 1;
        },
        createOrder: (userId, input, idempotencyKey, requestHash) =>
          tx.order.create({
            data: {
              userId,
              total: input.total,
              address: input.address,
              idempotencyKey,
              idempotencyHash: requestHash,
              status: "Processing",
              items: {
                create: input.items.map((item) => ({
                  productId: item.productId,
                  name: item.name,
                  price: item.price,
                  quantity: item.quantity,
                  image: item.image,
                })),
              },
            },
            include: { items: true },
          }),
        clearCart: async (userId) => {
          await tx.cartItem.deleteMany({ where: { userId } });
        },
      }),
    );
  }

  findByIdempotencyKey(userId: number, idempotencyKey: string) {
    return this.client.order.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      include: { items: true },
    });
  }

  findByUserId(userId: number) {
    return this.client.order.findMany({
      where: { userId },
      select: userOrderListSelect,
      orderBy: { createdAt: "desc" },
    });
  }

  findById(userId: number, orderId: number) {
    return this.client.order.findFirst({
      where: { id: orderId, userId },
      select: publicOrderSelect,
    });
  }

  findAll() {
    return this.client.order.findMany({
      select: adminOrderSelect,
      orderBy: { createdAt: "desc" },
    });
  }
}
