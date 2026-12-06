import type { PublicStats } from "../domain/stats.entity";
import type { StatsRepository } from "../domain/stats.repository";

export interface StatsService {
  getPublic(): Promise<PublicStats>;
}

export function createStatsService(repository: StatsRepository): StatsService {
  return {
    async getPublic() {
      const [productCount, reviewCount, orderCount] = await Promise.all([
        repository.countProducts(),
        repository.countReviews(),
        repository.countOrders(),
      ]);
      return { productCount, reviewCount, orderCount };
    },
  };
}
