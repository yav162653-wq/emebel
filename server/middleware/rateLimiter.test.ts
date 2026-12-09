import assert from "node:assert/strict";
import { Router } from "express";
import rateLimit, { MemoryStore } from "express-rate-limit";
import test from "node:test";
import { startHttpTestServer } from "../test-utils/http";
import { RateLimitStoreUnavailableError } from "../utils/errors";
import { env } from "../config/env";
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
    "auth-login",
    "auth-otp-request",
    "auth-otp-verify",
    "identity-link-request",
    "identity-link-verify",
    "identity-recovery-request",
    "identity-recovery-verify",
    "auth-password-reset",
    "api",
    "admin",
    "orders",
    "reviews",
  ]);
  assert.deepEqual(Object.keys(limiters), [
    "globalLimiter",
    "authLimiter",
    "loginLimiter",
    "otpRequestLimiter",
    "otpVerifyLimiter",
    "identityLinkRequestLimiter",
    "identityLinkVerifyLimiter",
    "identityRecoveryRequestLimiter",
    "identityRecoveryVerifyLimiter",
    "passwordResetLimiter",
    "apiLimiter",
    "adminLimiter",
    "orderLimiter",
    "reviewLimiter",
  ]);
});

test("OTP request limiter rejects requests after its configured threshold", async (t) => {
  const { otpRequestLimiter } = createRateLimiters(() => new MemoryStore());
  const router = Router();
  router.post("/otp/request", otpRequestLimiter, (_req, res) => res.sendStatus(202));
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/" });

  for (let attempt = 0; attempt < env.AUTH_OTP_REQUEST_RATE_LIMIT_MAX; attempt += 1) {
    const response = await fetch(`${baseUrl}/otp/request`, { method: "POST" });
    assert.equal(response.status, 202);
  }
  const limited = await fetch(`${baseUrl}/otp/request`, { method: "POST" });
  assert.equal(limited.status, 429);
  assert.equal((await limited.json() as { code: string }).code, "OTP_REQUEST_RATE_LIMITED");
});

test("identity link request and verify limiters use their configured thresholds", async (t) => {
  const { identityLinkRequestLimiter, identityLinkVerifyLimiter } =
    createRateLimiters(() => new MemoryStore());
  const router = Router();
  router.post("/identity-link/request", identityLinkRequestLimiter, (_req, res) => res.sendStatus(202));
  router.post("/identity-link/verify", identityLinkVerifyLimiter, (_req, res) => res.sendStatus(200));
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/" });

  for (let attempt = 0; attempt < env.IDENTITY_LINK_REQUEST_RATE_LIMIT_MAX; attempt += 1) {
    assert.equal(
      (await fetch(`${baseUrl}/identity-link/request`, { method: "POST" })).status,
      202,
    );
  }
  const requestLimited = await fetch(`${baseUrl}/identity-link/request`, { method: "POST" });
  assert.equal(requestLimited.status, 429);
  assert.equal(
    (await requestLimited.json() as { code: string }).code,
    "IDENTITY_LINK_REQUEST_RATE_LIMITED",
  );

  for (let attempt = 0; attempt < env.IDENTITY_LINK_VERIFY_RATE_LIMIT_MAX; attempt += 1) {
    assert.equal(
      (await fetch(`${baseUrl}/identity-link/verify`, { method: "POST" })).status,
      200,
    );
  }
  const verifyLimited = await fetch(`${baseUrl}/identity-link/verify`, { method: "POST" });
  assert.equal(verifyLimited.status, 429);
  assert.equal(
    (await verifyLimited.json() as { code: string }).code,
    "IDENTITY_LINK_VERIFY_RATE_LIMITED",
  );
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
