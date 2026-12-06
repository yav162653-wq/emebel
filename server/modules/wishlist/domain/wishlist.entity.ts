export interface WishlistItem {
  userId: number;
  productId: number;
}

export interface SyncInput {
  userId: number;
  productIds: number[];
}

export type SyncResult = number[];
