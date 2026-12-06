import type { ReviewListQuery } from "../../../../lib/api-zod/src";
import type {
  Review,
  ReviewListResult,
  ReviewSummaryAggregate,
  ReviewWithUser,
  ReviewWithUserProduct,
} from "./review.entity";

export interface ReviewRepository {
  getLatest(limit: number): Promise<ReviewWithUserProduct[]>;
  getByProduct(productId: number, query: ReviewListQuery): Promise<ReviewListResult>;
  getSummary(productId: number): Promise<ReviewSummaryAggregate>;
  getMyReview(userId: number, productId: number): Promise<Review | null>;
  upsert(
    userId: number,
    productId: number,
    rating: number,
    body: string | undefined,
    updatedAt: Date,
  ): Promise<ReviewWithUser>;
  remove(userId: number, productId: number): Promise<void>;
}
