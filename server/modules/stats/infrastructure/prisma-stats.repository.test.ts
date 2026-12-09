import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaStatsRepository } from "./prisma-stats.repository";

test("Prisma stats repository counts active products and all historical records", async () => {
  const calls: Array<{ model: string; args: unknown[] }> = [];
  const client = {
    product: {
      async count(...args: unknown[]) {
        calls.push({ model: "product", args });
        return 14;
      },
    },
    review: {
      async count(...args: unknown[]) {
        calls.push({ model: "review", args });
        return 23;
      },
    },
    order: {
      async count(...args: unknown[]) {
        calls.push({ model: "order", args });
        return 31;
      },
    },
  } as unknown as typeof db;
  const repository = new PrismaStatsRepository(client);

  const counts = await Promise.all([
    repository.countProducts(),
    repository.countReviews(),
    repository.countOrders(),
  ]);

  assert.deepEqual(counts, [14, 23, 31]);
  assert.deepEqual(calls, [
    { model: "product", args: [{ where: { archivedAt: null } }] },
    { model: "review", args: [] },
    { model: "order", args: [] },
  ]);
});
