import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import express, { type RequestHandler } from "express";
import session from "express-session";
import test, { type TestContext } from "node:test";
import { DomainError } from "../../../../packages/kernel/src";
import { errorHandler } from "../../../middleware/errorHandler";
import type { IdentityRecoveryService } from "../application/identity-recovery.service";
import { createIdentityRecoveryRouter } from "./identity-recovery.router";

async function createHarness(
  t: TestContext,
  service: Pick<IdentityRecoveryService, "getConfig" | "request" | "verify">,
) {
  const app = express();
  app.use(express.json());
  app.use(session({
    secret: "test-session-secret",
    resave: false,
    saveUninitialized: false,
  }));
  const authenticate: RequestHandler = (req, _res, next) => {
    req.session.userId = 42;
    next();
  };
  app.use("/api/identity/recovery", createIdentityRecoveryRouter(service, authenticate));
  app.use(errorHandler);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return {
    server: server as Server,
    url: `http://127.0.0.1:${address.port}/api/identity/recovery`,
  };
}

test("recovery routes return typed responses and map eligibility errors", async (t) => {
  const requestedUserIds: number[] = [];
  const verifiedUserIds: number[] = [];
  const service: Pick<IdentityRecoveryService, "getConfig" | "request" | "verify"> = {
    getConfig: () => ({
      enabled: true,
      otpTtlSeconds: 300,
      resendCooldownSeconds: 60,
      maxAttempts: 3,
    }),
    request: async (userId, input) => {
      requestedUserIds.push(userId);
      if (input.destination === "ineligible-chat") {
        throw new DomainError(
          "IDENTITY_RECOVERY_NOT_ELIGIBLE",
          "This identity is not eligible for recovery",
        );
      }
      return {
        challengeId: "recovery-challenge",
        expiresAt: new Date("2026-12-09T12:05:00.000Z"),
      };
    },
    verify: async (userId) => {
      verifiedUserIds.push(userId);
    },
  };
  const { url } = await createHarness(t, service);
  const configResponse = await fetch(`${url}/config`);
  assert.deepEqual(await configResponse.json(), {
    enabled: true,
    otpTtlSeconds: 300,
    resendCooldownSeconds: 60,
    maxAttempts: 3,
  });

  const requestResponse = await fetch(`${url}/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword: "password", destination: "542379572" }),
  });
  assert.equal(requestResponse.status, 202);
  assert.deepEqual(await requestResponse.json(), {
    challengeId: "recovery-challenge",
    expiresAt: "2026-12-09T12:05:00.000Z",
  });

  const verifyResponse = await fetch(`${url}/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId: "recovery-challenge", code: "123456" }),
  });
  assert.equal(verifyResponse.status, 200);
  assert.deepEqual(await verifyResponse.json(), { recovered: true });

  const conflictResponse = await fetch(`${url}/request`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword: "password", destination: "ineligible-chat" }),
  });
  assert.equal(conflictResponse.status, 409);
  assert.deepEqual(requestedUserIds, [42, 42]);
  assert.deepEqual(verifiedUserIds, [42]);
});
