import { db } from "../../../db/client";
import type { ProductCatalogRepository } from "../domain/product-catalog.repository";

export class PrismaProductCatalogRepository implements ProductCatalogRepository {
  constructor(private readonly client = db) {}

  findProductsByIds(productIds: number[]) {
    return this.client.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, price: true, stock: true },
    });
  }
}
