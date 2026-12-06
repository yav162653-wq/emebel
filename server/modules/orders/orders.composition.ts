import { createOrdersService } from "./application/orders.service";
import { PrismaOrderRepository } from "./infrastructure/prisma-order.repository";
import { PrismaProductCatalogRepository } from "./infrastructure/prisma-product-catalog.repository";
import { createOrdersRouter } from "./presentation/orders.router";

export const ordersService = createOrdersService({
  orders: new PrismaOrderRepository(),
  productCatalog: new PrismaProductCatalogRepository(),
});

export const ordersRouter = createOrdersRouter({ service: ordersService });
export default ordersRouter;
