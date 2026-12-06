import assert from "node:assert/strict";
import test from "node:test";
import type { HealthRepository } from "../domain/health.repository";
import {
  createHealthService,
  type ReadinessFailureTypes,
} from "./health.service";

function createHarness({
  databaseError,
  sessionStoreError,
  rateLimitStoreError,
  shuttingDown = false,
}: {
  databaseError?: unknown;
  sessionStoreError?: unknown;
  rateLimitStoreError?: unknown;
  shuttingDown?: boolean;
} = {}) {
  const calls: string[] = [];
  const failures: ReadinessFailureTypes[] = [];
  const repository: HealthRepository = {
    async checkDatabase() {
      calls.push("database");
      if (databaseError !== undefined) throw databaseError;
    },
  };
  const service = createHealthService({
    repository,
    async checkSessionStore() {
      calls.push("sessionStore");
      if (sessionStoreError !== undefined) throw sessionStoreError;
    },
    async checkRateLimitStore() {
      calls.push("rateLimitStore");
      if (rateLimitStoreError !== undefined) throw rateLimitStoreError;
    },
    isShuttingDown: () => shuttingDown,
    logReadinessFailure: (failureTypes) => failures.push(failureTypes),
  });

  return { service, calls, failures };
}

test("health service reports readiness when all dependency probes succeed", async () => {
  const harness = createHarness();

  const result = await harness.service.checkReadiness();

  assert.equal(result.status, "ready");
  assert.deepEqual(result.checks, {
    database: "ok",
    sessionStore: "ok",
    rateLimitStore: "ok",
  });
  assert.equal(typeof result.timestamp, "string");
  assert.deepEqual(harness.calls.sort(), ["database", "rateLimitStore", "sessionStore"]);
  assert.deepEqual(harness.failures, []);
});

test("health service reports failed probes without exposing error messages", async () => {
  const harness = createHarness({
    databaseError: new Error("private database detail"),
    rateLimitStoreError: "private store detail",
  });

  const result = await harness.service.checkReadiness();

  assert.equal(result.status, "not_ready");
  assert.deepEqual(result.checks, {
    database: "error",
    sessionStore: "ok",
    rateLimitStore: "error",
  });
  assert.deepEqual(harness.failures, [{
    databaseErrorType: "Error",
    sessionStoreErrorType: undefined,
    rateLimitStoreErrorType: "unknown",
  }]);
});

test("health service skips all probes during shutdown", async () => {
  const harness = createHarness({ shuttingDown: true });

  const result = await harness.service.checkReadiness();

  assert.equal(result.status, "not_ready");
  assert.equal(result.reason, "shutting_down");
  assert.deepEqual(result.checks, {
    database: "skipped",
    sessionStore: "skipped",
    rateLimitStore: "skipped",
  });
  assert.deepEqual(harness.calls, []);
  assert.deepEqual(harness.failures, []);
});
