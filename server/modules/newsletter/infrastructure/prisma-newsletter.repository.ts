import { db } from "../../../db/client";
import type { NewsletterRepository } from "../domain/newsletter.repository";

export class PrismaNewsletterRepository implements NewsletterRepository {
  constructor(private readonly client = db) {}

  findByEmail(email: string) {
    return this.client.newsletter.findUnique({ where: { email } });
  }

  create(email: string) {
    return this.client.newsletter.create({ data: { email } });
  }
}
