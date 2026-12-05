import assert from "node:assert/strict";
import { Router } from "express";
import rateLimit, { MemoryStore } from "express-rate-limit";
import test from "node:test";
import { startHttpTestServer } from "../test-utils/http";
import { RateLimitStoreUnavailableError } from "../utils/errors";
import { createRateLimiters } from "./rateLimiter";

test("rate limiters request separate injected stores by limiter name", () => {
  const requestedStores: string[] = [];

  const limiters = createRateLimiters((limiterName) => {
    requestedStores.push(limiterName);
    return new MemoryStore();
  });

  assert.deepEqual(requestedStores, [
    "global",
    "auth",
    "api",
    "admin",
    "orders",
    "reviews",
  ]);
  assert.deepEqual(Object.keys(limiters), [
    "globalLimiter",
    "authLimiter",
    "apiLimiter",
    "adminLimiter",
    "orderLimiter",
    "reviewLimiter",
  ]);
});

test("rate-limit store failures fail closed with a sanitized 503", async (t) => {
  const store = new MemoryStore();
  store.increment = async () => {
    throw new Error("adapter error", { cause: new RateLimitStoreUnavailableError() });
  };
  const router = Router();
  router.use("/limited", rateLimit({
    windowMs: 60_000,
    limit: 10,
    store,
    passOnStoreError: false,
  }));
  router.get("/limited", (_req, res) => res.json({ status: "ok" }));

  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/" });
  const response = await fetch(`${baseUrl}/limited`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Rate limiting service is temporarily unavailable",
    code: "RATE_LIMIT_STORE_UNAVAILABLE",
    requestId: "unknown",
  });
});
