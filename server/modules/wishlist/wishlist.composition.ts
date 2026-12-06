import { createWishlistService } from "./application/wishlist.service";
import { PrismaWishlistRepository } from "./infrastructure/prisma-wishlist.repository";
import { createWishlistRouter } from "./presentation/wishlist.router";

export const wishlistService = createWishlistService({
  repository: new PrismaWishlistRepository(),
});

export const wishlistRouter = createWishlistRouter(wishlistService);

export default wishlistRouter;
