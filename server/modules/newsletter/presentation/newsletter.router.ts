import { Router } from "express";
import type { NewsletterService } from "../application/newsletter.service";
import { asyncHandler } from "../../../utils/asyncHandler";
import { newsletterSubscribeSchema } from "../../../../lib/api-zod/src";

export function createNewsletterRouter(service: NewsletterService) {
  const router = Router();

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const { email } = newsletterSubscribeSchema.parse(req.body);
      const result = await service.subscribe(email);
      res.status(201).json(result);
    }),
  );

  return router;
}
