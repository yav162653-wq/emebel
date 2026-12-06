import { db } from "../../../db/client";
import type { HealthRepository } from "../domain/health.repository";

export class PrismaHealthRepository implements HealthRepository {
  constructor(
    private readonly probe: () => Promise<unknown> = () => db.$queryRaw`SELECT 1`,
  ) {}

  async checkDatabase(): Promise<void> {
    await this.probe();
  }
}
