import type { ProductSnapshot } from "./shopify.entity";

export interface ProductCatalogRepository {
  findProductsByIds(productIds: number[]): Promise<ProductSnapshot[]>;
}
