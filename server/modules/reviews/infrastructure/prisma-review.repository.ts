import { db } from "../../../db/client";
import type { ReviewListQuery } from "../../../../lib/api-zod/src";
import type { ReviewRepository } from "../domain/review.repository";

export class PrismaReviewRepository implements ReviewRepository {
  constructor(private readonly client = db) {}

  getLatest(limit: number) {
    return this.client.review.findMany({
      where: {
        body: { not: null },
        rating: { gte: 4 },
        product: { archivedAt: null },
      },
      include: {
        user: { select: { id: true, name: true, username: true } },
        product: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async getByProduct(productId: number, { page, pageSize }: ReviewListQuery) {
    const where = { productId, product: { archivedAt: null } };
    const [items, total] = await Promise.all([
      this.client.review.findMany({
        where,
        include: {
          user: { select: { id: true, name: true, username: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.client.review.count({ where }),
    ]);

    return { items, total, page, pageSize };
  }

  async getSummary(productId: number) {
    const summary = await this.client.review.aggregate({
      where: { productId, product: { archivedAt: null } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    return {
      count: summary._count._all,
      average: summary._avg.rating,
    };
  }

  getMyReview(userId: number, productId: number) {
    return this.client.review.findUnique({
      where: { productId_userId: { productId, userId } },
    });
  }

  upsert(
    userId: number,
    productId: number,
    rating: number,
    body: string | undefined,
    updatedAt: Date,
  ) {
    return this.client.review.upsert({
      where: { productId_userId: { productId, userId } },
      create: { productId, userId, rating, body },
      update: { rating, body, createdAt: updatedAt },
      include: {
        user: { select: { id: true, name: true, username: true } },
      },
    });
  }

  async remove(userId: number, productId: number): Promise<void> {
    await this.client.review.deleteMany({
      where: { productId, userId },
    });
  }
}
