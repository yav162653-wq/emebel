import { z } from "zod";
import {
  reviewInputSchema,
  type ReviewListQuery,
} from "../../../../lib/api-zod/src";

export type ReviewsListQuery = ReviewListQuery;
export type ReviewInput = z.infer<typeof reviewInputSchema>;
