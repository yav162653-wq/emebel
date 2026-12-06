import { db } from "../../../db/client";
import type {
  ProductFilter,
  ProductListCriteria,
  ProductRepository,
} from "../domain/product.repository";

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

  findById(id: number) {
    return this.client.product.findUnique({ where: { id } });
  }

  findWithFilter({ category, search, cursor, take }: ProductListCriteria) {
    const filter = buildProductFilter({ category, search });
    const where = {
      ...filter,
      ...(cursor ? { id: { gt: cursor } } : {}),
    };

    return this.client.product.findMany({
      where,
      orderBy: { id: "asc" },
      take,
    });
  }

  countWithFilter(filter: ProductFilter) {
    return this.client.product.count({ where: buildProductFilter(filter) });
  }
}
