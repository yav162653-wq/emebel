import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import type { ReadinessResult } from "../application/health.service";
import {
  createHealthRouter,
  type HealthRouterService,
} from "./health.router";

const timestamp = "2026-12-07T00:00:00.000Z";

function createHarness(result: ReadinessResult) {
  let readinessCalls = 0;
  const service: HealthRouterService = {
    async checkReadiness() {
      readinessCalls += 1;
      return result;
    },
  };
  return {
    router: createHealthRouter({ service, environment: "test" }),
    readinessCalls: () => readinessCalls,
  };
}

test("health route reports liveness without calling the readiness service", async (t) => {
  const harness = createHarness({
    status: "ready",
    checks: { database: "ok", sessionStore: "ok", rateLimitStore: "ok" },
    timestamp,
  });
  const baseUrl = await startHttpTestServer(t, harness.router, { mountPath: "/api" });

  const response = await fetch(`${baseUrl}/api/health`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.env, "test");
  assert.equal(typeof body.timestamp, "string");
  assert.equal(harness.readinessCalls(), 0);
});

test("health router maps ready application result to HTTP 200", async (t) => {
  const result: ReadinessResult = {
    status: "ready",
    checks: { database: "ok", sessionStore: "ok", rateLimitStore: "ok" },
    timestamp,
  };
  const harness = createHarness(result);
  const baseUrl = await startHttpTestServer(t, harness.router, { mountPath: "/api" });

  const response = await fetch(`${baseUrl}/api/ready`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), result);
  assert.equal(harness.readinessCalls(), 1);
});

test("health router maps not-ready application result to HTTP 503", async (t) => {
  const result: ReadinessResult = {
    status: "not_ready",
    checks: { database: "error", sessionStore: "ok", rateLimitStore: "ok" },
    timestamp,
  };
  const harness = createHarness(result);
  const baseUrl = await startHttpTestServer(t, harness.router, { mountPath: "/api" });

  const response = await fetch(`${baseUrl}/api/ready`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), result);
});

test("health router preserves shutdown readiness response", async (t) => {
  const result: ReadinessResult = {
    status: "not_ready",
    reason: "shutting_down",
    checks: { database: "skipped", sessionStore: "skipped", rateLimitStore: "skipped" },
    timestamp,
  };
  const harness = createHarness(result);
  const baseUrl = await startHttpTestServer(t, harness.router, { mountPath: "/api" });

  const response = await fetch(`${baseUrl}/api/ready`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), result);
});
