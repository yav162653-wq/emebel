import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import type { StatsService } from "../application/stats.service";
import { createStatsRouter } from "./stats.router";

test("public stats route returns the service response without authentication", async (t) => {
  let calls = 0;
  const service: StatsService = {
    async getPublic() {
      calls += 1;
      return { productCount: 14, reviewCount: 23, orderCount: 31 };
    },
  };
  const baseUrl = await startHttpTestServer(
    t,
    createStatsRouter(service),
    { mountPath: "/api/stats" },
  );

  const response = await fetch(`${baseUrl}/api/stats`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    productCount: 14,
    reviewCount: 23,
    orderCount: 31,
  });
  assert.equal(calls, 1);
});
