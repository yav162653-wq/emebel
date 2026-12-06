import type {
  CartItem,
  CartItemInput,
  CartItemOwnership,
  CartItemQuantityChange,
  CartItemWithProduct,
} from "./cart.entity";

export interface CartRepository {
  findProductById(productId: number): Promise<{ id: number } | null>;
  findByUser(userId: number): Promise<CartItemWithProduct[]>;
  addOrIncrement(input: CartItemInput): Promise<CartItem>;
  findOwnership(id: number): Promise<CartItemOwnership | null>;
  updateOwnedQuantity(input: CartItemQuantityChange): Promise<CartItem | null>;
  deleteOwned(input: CartItemOwnership): Promise<boolean>;
  clearByUser(userId: number): Promise<void>;
}
