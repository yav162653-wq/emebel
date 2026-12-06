import { Router } from "express";
import type { ReviewsService } from "../application/reviews.service";
import { asyncHandler } from "../../../utils/asyncHandler";
import { getAuthenticatedUserId, requireAuth } from "../../../middleware/auth";
import { reviewLimiter } from "../../../middleware/rateLimiter";
import {
  idParamSchema,
  latestReviewsQuerySchema,
  reviewListQuerySchema,
  reviewInputSchema,
} from "../../../../lib/api-zod/src";

export type ReviewsRouterService = ReviewsService;

export function createReviewsRouter(service: ReviewsRouterService) {
  const router = Router();

  router.get(
    "/latest",
    asyncHandler(async (req, res) => {
      const { limit } = latestReviewsQuerySchema.parse({ limit: req.query.limit });
      const reviews = await service.getLatest(limit);
      res.json(reviews);
    }),
  );

  router.get(
    "/:productId",
    asyncHandler(async (req, res) => {
      const productId = idParamSchema.parse(req.params.productId);
      const query = reviewListQuerySchema.parse(req.query);
      const reviews = await service.getByProduct(productId, query);
      res.json(reviews);
    }),
  );

  router.get(
    "/:productId/summary",
    asyncHandler(async (req, res) => {
      const productId = idParamSchema.parse(req.params.productId);
      const summary = await service.getSummary(productId);
      res.json(summary);
    }),
  );

  router.get(
    "/:productId/mine",
    requireAuth,
    asyncHandler(async (req, res) => {
      const productId = idParamSchema.parse(req.params.productId);
      const review = await service.getMyReview(getAuthenticatedUserId(req), productId);
      res.json(review ?? null);
    }),
  );

  router.post(
    "/:productId",
    requireAuth,
    reviewLimiter,
    asyncHandler(async (req, res) => {
      const productId = idParamSchema.parse(req.params.productId);
      const { rating, body } = reviewInputSchema.parse(req.body);
      const review = await service.upsert(getAuthenticatedUserId(req), productId, rating, body);
      res.status(201).json(review);
    }),
  );

  router.delete(
    "/:productId",
    requireAuth,
    asyncHandler(async (req, res) => {
      const productId = idParamSchema.parse(req.params.productId);
      const result = await service.remove(getAuthenticatedUserId(req), productId);
      res.json(result);
    }),
  );

  return router;
}
