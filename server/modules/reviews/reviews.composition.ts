import { createReviewsService } from "./application/reviews.service";
import { PrismaReviewRepository } from "./infrastructure/prisma-review.repository";
import { createReviewsRouter } from "./presentation/reviews.router";

export const reviewsService = createReviewsService({
  repository: new PrismaReviewRepository(),
});

export const reviewsRouter = createReviewsRouter(reviewsService);

export default reviewsRouter;
