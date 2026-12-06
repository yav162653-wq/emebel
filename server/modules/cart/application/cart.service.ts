import { ForbiddenError, NotFoundError } from "../../../utils/errors";
import type { CartRepository } from "../domain/cart.repository";
import type {
  CartItem,
  CartItemWithProduct,
} from "../domain/cart.entity";
import type { AddCartItemDto } from "./cart.dto";

export interface CartServiceDependencies {
  repository: CartRepository;
}

export function createCartService({ repository }: CartServiceDependencies) {
  async function assertOwner(userId: number, id: number) {
    const item = await repository.findOwnership(id);
    if (!item) throw new NotFoundError("Cart item");
    if (item.userId !== userId) throw new ForbiddenError();
  }

  return {
    getByUser(userId: number): Promise<CartItemWithProduct[]> {
      return repository.findByUser(userId);
    },

    async add(userId: number, dto: AddCartItemDto): Promise<CartItem> {
      const product = await repository.findProductById(dto.productId);
      if (!product) throw new NotFoundError("Product");
      return repository.addOrIncrement({
        userId,
        productId: dto.productId,
        quantity: dto.quantity,
      });
    },

    async updateQuantity(
      userId: number,
      id: number,
      quantity: number,
    ): Promise<CartItem | null> {
      await assertOwner(userId, id);
      if (quantity <= 0) {
        const deleted = await repository.deleteOwned({ id, userId });
        if (!deleted) throw new NotFoundError("Cart item");
        return null;
      }

      const item = await repository.updateOwnedQuantity({ id, userId, quantity });
      if (!item) throw new NotFoundError("Cart item");
      return item;
    },

    async remove(userId: number, id: number): Promise<void> {
      await assertOwner(userId, id);
      const deleted = await repository.deleteOwned({ id, userId });
      if (!deleted) throw new NotFoundError("Cart item");
    },

    clear(userId: number): Promise<void> {
      return repository.clearByUser(userId);
    },
  };
}
