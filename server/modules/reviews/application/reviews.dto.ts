import type { z } from "zod";
import {
  latestReviewResponseSchema,
  reviewInputSchema,
  reviewListResponseSchema,
  reviewListQuerySchema,
  reviewResponseSchema,
  reviewSummaryResponseSchema,
} from "../../../../lib/api-zod/src";

export type ReviewsListQuery = z.infer<typeof reviewListQuerySchema>;
export type ReviewInput = z.infer<typeof reviewInputSchema>;
export type ReviewResponseDto = z.infer<typeof reviewResponseSchema>;
export type ReviewListResponseDto = z.infer<typeof reviewListResponseSchema>;
export type ReviewSummaryResponseDto = z.infer<typeof reviewSummaryResponseSchema>;
export type LatestReviewResponseDto = z.infer<typeof latestReviewResponseSchema>;
