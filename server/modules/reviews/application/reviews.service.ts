import type { ReviewRepository } from "../domain/review.repository";
import type { ReviewInput, ReviewsListQuery } from "./reviews.dto";

export interface ReviewsServiceDependencies {
  repository: ReviewRepository;
}

export function createReviewsService({ repository }: ReviewsServiceDependencies) {
  return {
    getLatest(limit = 3) {
      return repository.getLatest(limit);
    },

    getByProduct(productId: number, query: ReviewsListQuery) {
      return repository.getByProduct(productId, query);
    },

    async getSummary(productId: number) {
      const summary = await repository.getSummary(productId);
      return {
        count: summary.count,
        average: Math.round((summary.average ?? 0) * 10) / 10,
      };
    },

    getMyReview(userId: number, productId: number) {
      return repository.getMyReview(userId, productId);
    },

    upsert(
      userId: number,
      productId: number,
      rating: ReviewInput["rating"],
      body?: ReviewInput["body"],
    ) {
      return repository.upsert(userId, productId, rating, body, new Date());
    },

    async remove(userId: number, productId: number) {
      await repository.remove(userId, productId);
      return { ok: true as const };
    },
  };
}

export type ReviewsService = ReturnType<typeof createReviewsService>;
