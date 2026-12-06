import { createNewsletterService } from "./application/newsletter.service";
import { PrismaNewsletterRepository } from "./infrastructure/prisma-newsletter.repository";
import { createNewsletterRouter } from "./presentation/newsletter.router";

export const newsletterService = createNewsletterService({
  repository: new PrismaNewsletterRepository(),
});

export const newsletterRouter = createNewsletterRouter(newsletterService);

export default newsletterRouter;
