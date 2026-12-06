import { createProductsService } from "./application/products.service";
import { PrismaProductRepository } from "./infrastructure/prisma-product.repository";
import { createProductsRouter } from "./presentation/products.router";

export const productsService = createProductsService({
  repository: new PrismaProductRepository(),
});

export const productsRouter = createProductsRouter(productsService);
export default productsRouter;
