import { db } from "../../../db/client";
import { fromDatabaseMoney } from "../../../db/money";
import { env } from "../../../config/env";
import { mapStoredProductImages } from "../../product-media/infrastructure/product-image-url";
import type { Product } from "../domain/product.entity";
import type {
  ProductFilter,
  ProductListCriteria,
  ProductRepository,
} from "../domain/product.repository";
import type { Prisma } from "@prisma/client";

const productWithImages = {
  images: { orderBy: { position: "asc" as const } },
} as const;

type PrismaProduct = Prisma.ProductGetPayload<{ include: typeof productWithImages }>;

function mapProduct({ price, archivedAt, images: storedImages, ...product }: PrismaProduct): Product {
  void archivedAt;
  const images = mapStoredProductImages(
    storedImages,
    env.PRODUCT_MEDIA_BASE_URL,
    env.PRODUCT_MEDIA_DELIVERY_MODE,
  );
  const materials = product.materials.length > 0
    ? product.materials
    : product.material
      ? [product.material]
      : [];
  return {
    ...product,
    image: images[0]?.url ?? product.image,
    material: materials[0] ?? "",
    materials,
    images,
    price: fromDatabaseMoney(price, "product.price"),
  };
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
    const product = await this.client.product.findFirst({
      where: { id, archivedAt: null },
      include: productWithImages,
    });
    return product ? mapProduct(product) : null;
  }

  async findWithFilter({ category, search, cursor, take }: ProductListCriteria) {
    const filter = buildProductFilter({ category, search });
    const where = {
      archivedAt: null,
      ...filter,
      ...(cursor ? { id: { gt: cursor } } : {}),
    };

    const products = await this.client.product.findMany({
      where,
      orderBy: { id: "asc" },
      take,
      include: productWithImages,
    });
    return products.map(mapProduct);
  }

  countWithFilter(filter: ProductFilter) {
    return this.client.product.count({
      where: { archivedAt: null, ...buildProductFilter(filter) },
    });
  }
}
