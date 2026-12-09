import { db } from "../../../db/client";
import { NotFoundError } from "../../../utils/errors";
import type { SyncInput } from "../domain/wishlist.entity";
import type { WishlistRepository } from "../domain/wishlist.repository";

type WishlistCreateManyInput = {
  data: { userId: number; productId: number }[];
  skipDuplicates: true;
};

type WishlistSynchronizer = (userId: number, productIds: number[]) => Promise<void>;

export function createWishlistSynchronizer(
  findProducts: (productIds: number[]) => Promise<{ id: number }[]>,
  createMany: (input: WishlistCreateManyInput) => Promise<unknown>,
): WishlistSynchronizer {
  return async (userId, productIds) => {
    if (productIds.length === 0) return;
    const products = await findProducts(productIds);
    if (products.length === 0) return;

    await createMany({
      data: products.map(({ id }) => ({ userId, productId: id })),
      skipDuplicates: true,
    });
  };
}

export class PrismaWishlistRepository implements WishlistRepository {
  private readonly synchronize: WishlistSynchronizer;

  constructor(private readonly client = db) {
    this.synchronize = createWishlistSynchronizer(
      (productIds) => this.client.product.findMany({
        where: { id: { in: productIds }, archivedAt: null },
        select: { id: true },
      }),
      (input) => this.client.wishlist.createMany(input),
    );
  }

  async getIds(userId: number): Promise<number[]> {
    const rows = await this.client.wishlist.findMany({
      where: { userId, product: { archivedAt: null } },
      select: { productId: true },
      orderBy: { createdAt: "desc" },
    });
    return rows.map(({ productId }) => productId);
  }

  async add(userId: number, productId: number): Promise<void> {
    const product = await this.client.product.findFirst({
      where: { id: productId, archivedAt: null },
      select: { id: true },
    });
    if (!product) throw new NotFoundError("Product");
    await this.client.wishlist.upsert({
      where: { userId_productId: { userId, productId } },
      update: {},
      create: { userId, productId },
    });
  }

  async remove(userId: number, productId: number): Promise<void> {
    await this.client.wishlist.deleteMany({ where: { userId, productId } });
  }

  async clear(userId: number): Promise<void> {
    await this.client.wishlist.deleteMany({ where: { userId } });
  }

  sync({ userId, productIds }: SyncInput): Promise<void> {
    return this.synchronize(userId, productIds);
  }
}
