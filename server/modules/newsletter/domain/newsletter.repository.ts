import type { NewsletterSubscriber } from "./newsletter.entity";

export interface NewsletterRepository {
  findByEmail(email: string): Promise<NewsletterSubscriber | null>;
  create(email: string): Promise<NewsletterSubscriber>;
}
