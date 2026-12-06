export interface StatsRepository {
  countProducts(): Promise<number>;
  countReviews(): Promise<number>;
  countOrders(): Promise<number>;
}
