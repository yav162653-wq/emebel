import { db } from "../../../db/client";
import { fromDatabaseMoney } from "../../../db/money";
import type { ProductCatalogRepository } from "../domain/product-catalog.repository";

export class PrismaProductCatalogRepository implements ProductCatalogRepository {
  constructor(private readonly client = db) {}

  async findOrderProducts(productIds: number[]) {
    const products = await this.client.product.findMany({
      where: { id: { in: productIds }, archivedAt: null },
      select: { id: true, name: true, price: true, currency: true, image: true, stock: true },
    });
    return products.map(({ price, ...product }) => ({
      ...product,
      price: fromDatabaseMoney(price, "product.price"),
    }));
  }
}
