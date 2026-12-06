import type { z } from "zod";
import {
  newsletterResponseSchema,
  newsletterSubscribeSchema,
} from "../../../../lib/api-zod/src";

export type NewsletterSubscribeDto = z.infer<typeof newsletterSubscribeSchema>;
export type NewsletterResponseDto = z.infer<typeof newsletterResponseSchema>;
export type NewsletterSubscribeResult = NewsletterResponseDto;
