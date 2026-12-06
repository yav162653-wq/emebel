import assert from "node:assert/strict";
import test from "node:test";
import type { MetricsEndpoint } from "../../../config/metrics";
import { PrometheusMetricsRepository } from "./prometheus-metrics.repository";

test("Prometheus metrics adapter delegates to the injected existing endpoint", async () => {
  const calls: string[] = [];
  const metrics: MetricsEndpoint = {
    contentType: "text/plain; version=0.0.4",
    async render() {
      calls.push("render");
      return "http_requests_total 1\n";
    },
  };
  const repository = new PrometheusMetricsRepository(metrics);

  assert.equal(repository.getContentType(), metrics.contentType);
  assert.deepEqual(await repository.readMetrics(), {
    body: "http_requests_total 1\n",
  });
  assert.deepEqual(calls, ["render"]);
});
