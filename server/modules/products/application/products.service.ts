import { NotFoundError } from "../../../utils/errors";
import type { Product, ProductListResult } from "../domain/product.entity";
import type { ProductFilter, ProductRepository } from "../domain/product.repository";
import type { GetProductsQuery } from "./products.dto";

export interface ProductsServiceDependencies {
  repository: ProductRepository;
}

export function createProductsService({ repository }: ProductsServiceDependencies) {
  return {
    async getAll(query: GetProductsQuery): Promise<ProductListResult> {
      const filter: ProductFilter = {
        ...(query.category ? { category: query.category } : {}),
        ...(query.search ? { search: query.search } : {}),
      };
      const [rows, total] = await Promise.all([
        repository.findWithFilter({
          ...filter,
          ...(query.cursor ? { cursor: query.cursor } : {}),
          take: query.limit + 1,
        }),
        repository.countWithFilter(filter),
      ]);
      const hasMore = rows.length > query.limit;
      const items = hasMore ? rows.slice(0, query.limit) : rows;

      return {
        items,
        total,
        nextCursor: hasMore ? items[items.length - 1].id : null,
      };
    },

    async getById(id: number): Promise<Product> {
      const product = await repository.findById(id);
      if (!product) throw new NotFoundError("Product");
      return product;
    },
  };
}
