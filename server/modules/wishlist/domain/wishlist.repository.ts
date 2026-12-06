import type { SyncInput } from "./wishlist.entity";

export interface WishlistRepository {
  getIds(userId: number): Promise<number[]>;
  add(userId: number, productId: number): Promise<void>;
  remove(userId: number, productId: number): Promise<void>;
  clear(userId: number): Promise<void>;
  sync(input: SyncInput): Promise<void>;
}
