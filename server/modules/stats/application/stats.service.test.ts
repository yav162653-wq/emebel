import assert from "node:assert/strict";
import test from "node:test";
import type { StatsRepository } from "../domain/stats.repository";
import { createStatsService } from "./stats.service";

test("stats service runs all counts concurrently and preserves the public response shape", async () => {
  let startedCount = 0;
  let resolveAllStarted!: () => void;
  const allStarted = new Promise<void>((resolve) => {
    resolveAllStarted = resolve;
  });
  const count = (value: number) => async () => {
    startedCount += 1;
    if (startedCount === 3) resolveAllStarted();
    return value;
  };
  const repository: StatsRepository = {
    countProducts: count(14),
    countReviews: count(23),
    countOrders: count(31),
  };
  const service = createStatsService(repository);

  const resultPromise = service.getPublic();
  await allStarted;

  assert.equal(startedCount, 3);
  assert.deepEqual(await resultPromise, {
    productCount: 14,
    reviewCount: 23,
    orderCount: 31,
  });
});
