import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import { createGracefulShutdown } from "./graceful-shutdown";

async function listen(server: ReturnType<typeof createServer>): Promise<string> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Unable to resolve the HTTP test server address");
  }
  return `http://127.0.0.1:${address.port}`;
}

function createShutdown(
  server: ReturnType<typeof createServer>,
  calls: string[],
  options: {
    gracePeriodMs?: number;
    databaseClose?: () => Promise<void>;
    onFailure?: () => void;
  } = {},
) {
  return createGracefulShutdown({
    server,
    markNotReady: () => calls.push("not-ready"),
    closeDatabase: options.databaseClose ?? (async () => { calls.push("database"); }),
    closeSessionStore: async () => { calls.push("session"); },
    closeRateLimitStore: async () => { calls.push("rate-limit-store"); },
    closeSiteSettingsCache: async () => { calls.push("site-settings-cache"); },
    shutdownTelemetry: async () => { calls.push("telemetry"); },
    onFailure: options.onFailure ?? (() => undefined),
    gracePeriodMs: options.gracePeriodMs ?? 250,
  });
}

test("shutdown drains in-flight requests before closing dependencies and ignores repeated signals", async (t) => {
  let markStarted!: () => void;
  const requestStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  let finishRequest!: () => void;
  const requestCanFinish = new Promise<void>((resolve) => { finishRequest = resolve; });
  const server = createServer((_req, res) => {
    markStarted();
    void requestCanFinish.then(() => res.end("finished"));
  });
  let forceCloseCalls = 0;
  const closeAllConnections = server.closeAllConnections.bind(server);
  server.closeAllConnections = () => {
    forceCloseCalls += 1;
    closeAllConnections();
  };
  const baseUrl = await listen(server);
  t.after(() => {
    server.closeAllConnections();
    if (server.listening) server.close();
  });

  const calls: string[] = [];
  const shutdown = createShutdown(server, calls, { gracePeriodMs: 2_000 });
  const responsePromise = fetch(baseUrl);
  await requestStarted;

  const firstShutdown = shutdown("SIGTERM");
  const repeatedShutdown = shutdown("SIGINT");
  assert.strictEqual(repeatedShutdown, firstShutdown);
  assert.deepEqual(calls, ["not-ready"]);

  finishRequest();
  const response = await responsePromise;
  assert.equal(await response.text(), "finished");
  await firstShutdown;
  assert.deepEqual(calls, [
    "not-ready",
    "database",
    "session",
    "rate-limit-store",
    "site-settings-cache",
    "telemetry",
  ]);
  assert.equal(forceCloseCalls, 0);
});

test("shutdown force-closes connections after the grace period", async (t) => {
  let markStarted!: () => void;
  const requestStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const server = createServer(() => markStarted());
  const baseUrl = await listen(server);
  t.after(() => {
    server.closeAllConnections();
    if (server.listening) server.close();
  });

  const calls: string[] = [];
  const shutdown = createShutdown(server, calls, { gracePeriodMs: 20 });
  const responsePromise = fetch(baseUrl).then(
    () => undefined,
    () => undefined,
  );
  await requestStarted;
  await shutdown("SIGTERM");
  await responsePromise;

  assert.deepEqual(calls, [
    "not-ready",
    "database",
    "session",
    "rate-limit-store",
    "site-settings-cache",
    "telemetry",
  ]);
});

test("shutdown continues cleanup and reports failure when a resource close fails", async (t) => {
  const server = createServer();
  await listen(server);
  t.after(() => {
    if (server.listening) server.close();
  });

  const calls: string[] = [];
  const shutdown = createShutdown(server, calls, {
    databaseClose: async () => {
      calls.push("database");
      throw new Error("database close failed");
    },
    onFailure: () => calls.push("failure"),
  });

  await shutdown("SIGTERM");
  assert.deepEqual(calls, [
    "not-ready",
    "database",
    "session",
    "rate-limit-store",
    "site-settings-cache",
    "telemetry",
    "failure",
  ]);
});
