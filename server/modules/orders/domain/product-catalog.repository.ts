import type { OrderProductSnapshot } from "./order.entity";

export interface ProductCatalogRepository {
  findOrderProducts(productIds: number[]): Promise<OrderProductSnapshot[]>;
}
