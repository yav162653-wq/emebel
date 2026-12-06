import { createCartService } from "./application/cart.service";
import { PrismaCartRepository } from "./infrastructure/prisma-cart.repository";
import { createCartRouter } from "./presentation/cart.router";

export const cartService = createCartService({
  repository: new PrismaCartRepository(),
});

export const cartRouter = createCartRouter(cartService);
export default cartRouter;
