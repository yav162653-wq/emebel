import { ConflictError } from "../../../utils/errors";
import type { NewsletterRepository } from "../domain/newsletter.repository";
import type { NewsletterSubscribeResult } from "./newsletter.dto";

export interface NewsletterService {
  subscribe(email: string): Promise<NewsletterSubscribeResult>;
}

export function createNewsletterService(dependencies: {
  repository: NewsletterRepository;
}): NewsletterService {
  const { repository } = dependencies;

  return {
    async subscribe(email) {
      const normalizedEmail = email.trim().toLowerCase();
      const existing = await repository.findByEmail(normalizedEmail);
      if (existing) {
        throw new ConflictError("Email is already subscribed");
      }

      await repository.create(normalizedEmail);
      return { ok: true, message: "Subscribed successfully" };
    },
  };
}
