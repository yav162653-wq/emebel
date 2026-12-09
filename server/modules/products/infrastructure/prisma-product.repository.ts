import { db } from "../../../db/client";
import { fromDatabaseMoney } from "../../../db/money";
import type { Product } from "../domain/product.entity";
import type {
  ProductFilter,
  ProductListCriteria,
  ProductRepository,
} from "../domain/product.repository";
import type { Product as PrismaProduct } from "@prisma/client";

function mapProduct({ price, ...product }: PrismaProduct): Product {
  return { ...product, price: fromDatabaseMoney(price, "product.price") };
}

function buildProductFilter({ category, search }: ProductFilter) {
  return {
    ...(category ? { category } : {}),
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" as const } },
        { description: { contains: search, mode: "insensitive" as const } },
        { category: { contains: search, mode: "insensitive" as const } },
      ],
    } : {}),
  };
}

export class PrismaProductRepository implements ProductRepository {
  constructor(private readonly client = db) {}

  async findById(id: number) {
    const product = await this.client.product.findUnique({ where: { id } });
    return product ? mapProduct(product) : null;
  }

  async findWithFilter({ category, search, cursor, take }: ProductListCriteria) {
    const filter = buildProductFilter({ category, search });
    const where = {
      ...filter,
      ...(cursor ? { id: { gt: cursor } } : {}),
    };

    const products = await this.client.product.findMany({
      where,
      orderBy: { id: "asc" },
      take,
    });
    return products.map(mapProduct);
  }

  countWithFilter(filter: ProductFilter) {
    return this.client.product.count({ where: buildProductFilter(filter) });
  }
}
