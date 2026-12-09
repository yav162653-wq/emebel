import { db } from "../../../db/client";
import { fromDatabaseMoney } from "../../../db/money";
import type { CartRepository } from "../domain/cart.repository";
import type {
  CartItemInput,
  CartItemOwnership,
  CartItemQuantityChange,
} from "../domain/cart.entity";

export class PrismaCartRepository implements CartRepository {
  constructor(private readonly client = db) {}

  findProductById(productId: number) {
    return this.client.product.findFirst({
      where: { id: productId, archivedAt: null },
      select: { id: true },
    });
  }

  async findByUser(userId: number) {
    const items = await this.client.cartItem.findMany({
      where: { userId, product: { archivedAt: null } },
      include: { product: true },
      orderBy: { id: "asc" },
    });
    return items.map(({ product, ...item }) => {
      const { archivedAt, ...activeProduct } = product;
      void archivedAt;
      return {
        ...item,
        product: {
          ...activeProduct,
          price: fromDatabaseMoney(product.price, "product.price"),
        },
      };
    });
  }

  addOrIncrement({ userId, productId, quantity }: CartItemInput) {
    return this.client.cartItem.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId, quantity },
      update: { quantity: { increment: quantity } },
    });
  }

  findOwnership(id: number) {
    return this.client.cartItem.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
  }

  updateOwnedQuantity({ id, userId, quantity }: CartItemQuantityChange) {
    return this.client.$transaction(async (tx) => {
      const result = await tx.cartItem.updateMany({
        where: { id, userId },
        data: { quantity },
      });
      if (result.count === 0) return null;
      return tx.cartItem.findUnique({ where: { id, userId } });
    });
  }

  async deleteOwned({ id, userId }: CartItemOwnership): Promise<boolean> {
    const result = await this.client.cartItem.deleteMany({ where: { id, userId } });
    return result.count > 0;
  }

  async clearByUser(userId: number): Promise<void> {
    await this.client.cartItem.deleteMany({ where: { userId } });
  }
}
