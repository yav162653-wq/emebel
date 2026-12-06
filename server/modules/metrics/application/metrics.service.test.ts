import assert from "node:assert/strict";
import test from "node:test";
import { createMetricsService } from "./metrics.service";

test("metrics service delegates body rendering and content type reads", async () => {
  const calls: string[] = [];
  const service = createMetricsService({
    async readMetrics() {
      calls.push("readMetrics");
      return { body: "test_metric 1\n" };
    },
    getContentType() {
      calls.push("getContentType");
      return "text/plain; version=0.0.4";
    },
  });

  assert.equal(service.getContentType(), "text/plain; version=0.0.4");
  assert.deepEqual(await service.readMetrics(), { body: "test_metric 1\n" });
  assert.deepEqual(calls, ["getContentType", "readMetrics"]);
});
