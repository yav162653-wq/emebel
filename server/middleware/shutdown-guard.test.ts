import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { createShutdownGuard } from "./shutdown-guard";

test("shutdown guard rejects new requests but allows health endpoints", async (t) => {
  const app = express();
  let applicationRouteCalls = 0;
  app.use(createShutdownGuard(() => true));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/ready", (_req, res) => res.status(503).json({ status: "not_ready" }));
  app.get("/api/products", (_req, res) => {
    applicationRouteCalls += 1;
    res.json({ status: "ok" });
  });

  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    if (server.listening) {
      server.close();
      await once(server, "close");
    }
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200);

  const readinessResponse = await fetch(`${baseUrl}/api/ready`);
  assert.equal(readinessResponse.status, 503);

  const applicationResponse = await fetch(`${baseUrl}/api/products`);
  assert.equal(applicationResponse.status, 503);
  assert.equal((await applicationResponse.json()).status, "shutting_down");
  assert.equal(applicationResponse.headers.get("connection"), "close");
  assert.equal(applicationRouteCalls, 0);
});
