import { db } from "../../../db/client";
import type { StatsRepository } from "../domain/stats.repository";

export class PrismaStatsRepository implements StatsRepository {
  constructor(private readonly client = db) {}

  countProducts() {
    return this.client.product.count({ where: { archivedAt: null } });
  }

  countReviews() {
    return this.client.review.count();
  }

  countOrders() {
    return this.client.order.count();
  }
}
