import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import express, { Router } from "express";
import rateLimit from "express-rate-limit";
import { createClient } from "redis";
import test from "node:test";
import { startHttpTestServer } from "../test-utils/http";
import {
  closeRateLimitStore,
  connectRateLimitStore,
  createRateLimitStoreFactory,
  getRateLimitStoreFactory,
  pingRateLimitStore,
} from "../config/rateLimitStore";
import "./rateLimiter";

const phase = process.env.VALKEY_TEST_PHASE;
const valkeyUrl = process.env.VALKEY_TEST_URL;
const installPrefix = process.env.VALKEY_TEST_PREFIX;

function requiredTestValue(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is required for the Valkey integration test`);
  }
  return value;
}

function createTestRouter(
  createStore: ReturnType<typeof createRateLimitStoreFactory>,
  labels: string[],
  windowMs = 60_000,
) {
  const router = Router();
  for (const label of labels) {
    router.get(
      `/${label}`,
      rateLimit({
        windowMs,
        limit: 1,
        standardHeaders: false,
        legacyHeaders: false,
        store: createStore("shared-counter"),
      }),
      (_req, res) => res.status(200).send("allowed"),
    );
  }
  return router;
}

function configuredStoreFactory() {
  const storeFactory = getRateLimitStoreFactory();
  if (!storeFactory) {
    throw new Error("Valkey store factory was not configured for the integration test");
  }
  return storeFactory;
}

test("Valkey store shares counters, isolates prefixes, and expires windows", {
  skip: phase !== "exercise",
}, async (t) => {
  const url = requiredTestValue("VALKEY_TEST_URL", valkeyUrl);
  const prefix = requiredTestValue("VALKEY_TEST_PREFIX", installPrefix);
  await connectRateLimitStore();
  await pingRateLimitStore();
  t.after(() => closeRateLimitStore());

  const client = createClient({ url, disableOfflineQueue: true });
  client.on("error", () => undefined);
  await client.connect();
  t.after(async () => {
    if (client.isReady) {
      await client.quit();
    } else {
      client.destroy();
    }
  });

  const createStore = createRateLimitStoreFactory(
    async (...args) => client.sendCommand(args),
    prefix,
  );
  const baseUrl = await startHttpTestServer(
    t,
    createTestRouter(createStore, ["replica-one", "replica-two"], 400),
    { mountPath: "/" },
  );

  assert.equal((await fetch(`${baseUrl}/replica-one`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/replica-two`)).status, 429);

  const isolatedClient = createClient({ url, disableOfflineQueue: true });
  isolatedClient.on("error", () => undefined);
  await isolatedClient.connect();
  t.after(async () => {
    if (isolatedClient.isReady) {
      await isolatedClient.quit();
    } else {
      isolatedClient.destroy();
    }
  });
  const isolatedStore = createRateLimitStoreFactory(
    async (...args) => isolatedClient.sendCommand(args),
    `${prefix}-isolated`,
  );
  const isolatedBaseUrl = await startHttpTestServer(
    t,
    createTestRouter(isolatedStore, ["isolated"]),
    { mountPath: "/" },
  );
  assert.equal((await fetch(`${isolatedBaseUrl}/isolated`)).status, 200);

  await new Promise((resolve) => setTimeout(resolve, 450));
  assert.equal((await fetch(`${baseUrl}/replica-two`)).status, 200);

  const restartBaseUrl = await startHttpTestServer(
    t,
    createTestRouter(configuredStoreFactory(), ["before-restart"]),
    { mountPath: "/" },
  );
  assert.equal((await fetch(`${restartBaseUrl}/before-restart`)).status, 200);
});

test("Valkey-persisted counters remain after a Valkey container restart", {
  skip: phase !== "persistence",
}, async (t) => {
  requiredTestValue("VALKEY_TEST_URL", valkeyUrl);
  requiredTestValue("VALKEY_TEST_PREFIX", installPrefix);
  await connectRateLimitStore();
  await pingRateLimitStore();
  t.after(() => closeRateLimitStore());

  const baseUrl = await startHttpTestServer(
    t,
    createTestRouter(configuredStoreFactory(), ["after-restart"]),
    { mountPath: "/" },
  );

  const response = await fetch(`${baseUrl}/after-restart`);
  assert.equal(response.status, 429);
});

test("Valkey outages fail closed with HTTP 503", {
  skip: phase !== "outage",
}, async (t) => {
  const url = requiredTestValue("VALKEY_TEST_URL", valkeyUrl);
  const prefix = requiredTestValue("VALKEY_TEST_PREFIX", installPrefix);
  const containerName = requiredTestValue("VALKEY_TEST_CONTAINER", process.env.VALKEY_TEST_CONTAINER);

  await connectRateLimitStore();
  await pingRateLimitStore();
  t.after(() => closeRateLimitStore());

  const router = createTestRouter(configuredStoreFactory(), ["limited"]);
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/" });

  execFileSync("docker", ["stop", containerName], { stdio: "ignore" });
  await new Promise((resolve) => setTimeout(resolve, 150));
  const response = await fetch(`${baseUrl}/limited`);
  assert.equal(response.status, 503);
  assert.equal(
    (await response.json()).code,
    "RATE_LIMIT_STORE_UNAVAILABLE",
  );
});
