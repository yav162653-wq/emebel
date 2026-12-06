import type { Product } from "./product.entity";

export interface ProductFilter {
  category?: string;
  search?: string;
}

export interface ProductListCriteria extends ProductFilter {
  cursor?: number;
  take: number;
}

export interface ProductRepository {
  findById(id: number): Promise<Product | null>;
  findWithFilter(criteria: ProductListCriteria): Promise<Product[]>;
  countWithFilter(filter: ProductFilter): Promise<number>;
}
