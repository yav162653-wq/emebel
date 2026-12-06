import assert from "node:assert/strict";
import test from "node:test";
import { Registry } from "@prometheus-io/client";
import { startHttpTestServer } from "../../../test-utils/http";
import { createMetricsRouter } from "./metrics.router";

test("production metrics endpoint requires its configured bearer token", async (t) => {
  const metrics = {
    getContentType() {
      return Registry.PROMETHEUS_CONTENT_TYPE;
    },
    async readMetrics() {
      return { body: "# HELP test_metric A test metric.\ntest_metric 1\n" };
    },
  };
  const baseUrl = await startHttpTestServer(
    t,
    createMetricsRouter(metrics, { environment: "production", token: "a".repeat(32) }),
    { mountPath: "/api" },
  );

  const unauthorized = await fetch(`${baseUrl}/api/metrics`);
  assert.equal(unauthorized.status, 404);
  const invalidToken = await fetch(`${baseUrl}/api/metrics`, {
    headers: { authorization: `Bearer ${"b".repeat(32)}` },
  });
  assert.equal(invalidToken.status, 404);
  const wrongLengthToken = await fetch(`${baseUrl}/api/metrics`, {
    headers: { authorization: `Bearer ${"a".repeat(31)}` },
  });
  assert.equal(wrongLengthToken.status, 404);
  const authorized = await fetch(`${baseUrl}/api/metrics`, {
    headers: { authorization: `Bearer ${"a".repeat(32)}` },
  });
  assert.equal(authorized.status, 200);
  assert.match(authorized.headers.get("content-type") ?? "", /text\/plain/);
  assert.match(await authorized.text(), /test_metric 1/);
});

test("production metrics endpoint stays hidden when its token is not configured", async (t) => {
  const baseUrl = await startHttpTestServer(
    t,
    createMetricsRouter({
      getContentType() {
        return Registry.PROMETHEUS_CONTENT_TYPE;
      },
      async readMetrics() {
        return { body: "" };
      },
    }, { environment: "production" }),
    { mountPath: "/api" },
  );

  assert.equal((await fetch(`${baseUrl}/api/metrics`)).status, 404);
});

test("development metrics endpoint is accessible without a configured token", async (t) => {
  const metrics = {
    getContentType() {
      return Registry.PROMETHEUS_CONTENT_TYPE;
    },
    async readMetrics() {
      return { body: "test_metric 1\n" };
    },
  };
  const baseUrl = await startHttpTestServer(
    t,
    createMetricsRouter(metrics, { environment: "development" }),
    { mountPath: "/api" },
  );

  const response = await fetch(`${baseUrl}/api/metrics`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /text\/plain/);
  assert.equal(await response.text(), "test_metric 1\n");
});

test("development metrics endpoint requires a configured token when present", async (t) => {
  const metrics = {
    getContentType() {
      return Registry.PROMETHEUS_CONTENT_TYPE;
    },
    async readMetrics() {
      return { body: "test_metric 1\n" };
    },
  };
  const token = "b".repeat(32);
  const baseUrl = await startHttpTestServer(
    t,
    createMetricsRouter(metrics, { environment: "development", token }),
    { mountPath: "/api" },
  );

  assert.equal((await fetch(`${baseUrl}/api/metrics`)).status, 404);
  const authorized = await fetch(`${baseUrl}/api/metrics`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(authorized.status, 200);
});
