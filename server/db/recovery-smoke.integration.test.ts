import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { closeRateLimitStore } from "../config/rateLimitStore";
import { closeSessionStore } from "../config/session";
import { closeDatabase } from "./client";
import { createApp } from "../app";

test("restored database supports readiness and product catalog reads", async (t) => {
  const server = createServer(createApp());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    await Promise.all([
      closeDatabase(),
      closeSessionStore(),
      closeRateLimitStore(),
    ]);
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const readiness = await fetch(`${baseUrl}/api/ready`);
  assert.equal(readiness.status, 200);

  const catalog = await fetch(`${baseUrl}/api/products?limit=1`);
  assert.equal(catalog.status, 200);
  const body = await catalog.json();
  assert.ok(Array.isArray(body.items));
  assert.equal(typeof body.total, "number");
});
