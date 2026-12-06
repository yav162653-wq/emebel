import type { SyncInput, SyncResult } from "../domain/wishlist.entity";
import type { WishlistRepository } from "../domain/wishlist.repository";
import type { WishlistSyncDto } from "./wishlist.dto";

export interface WishlistServiceDependencies {
  repository: WishlistRepository;
}

export function createWishlistService({ repository }: WishlistServiceDependencies) {
  return {
    getIds(userId: number): Promise<number[]> {
      return repository.getIds(userId);
    },

    add(userId: number, productId: number): Promise<void> {
      return repository.add(userId, productId);
    },

    remove(userId: number, productId: number): Promise<void> {
      return repository.remove(userId, productId);
    },

    clear(userId: number): Promise<void> {
      return repository.clear(userId);
    },

    async sync(
      userId: number,
      productIds: WishlistSyncDto["productIds"],
    ): Promise<SyncResult> {
      const input: SyncInput = { userId, productIds };
      await repository.sync(input);
      return repository.getIds(userId);
    },
  };
}

export type WishlistService = ReturnType<typeof createWishlistService>;
