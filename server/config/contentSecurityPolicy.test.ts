import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import helmet from "helmet";
import { once } from "node:events";

import { createCspDirectives } from "./contentSecurityPolicy";

async function getPolicyHeader(isProduction: boolean, imageCdnOrigins: readonly string[]) {
  const app = express();
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        directives: createCspDirectives(isProduction, imageCdnOrigins),
      },
    }),
  );
  app.get("/", (_request, response) => response.sendStatus(204));

  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");

    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(response.status, 204);
    return response.headers.get("content-security-policy");
  } finally {
    if (server.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }
}

function getDirectiveValues(policy: string, name: string) {
  const directive = policy
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${name} `));

  assert.ok(directive, `Expected ${name} directive`);
  return directive.split(/\s+/).slice(1);
}

test("CSP headers preserve default image sources and add configured origins in both environments", async () => {
  for (const isProduction of [false, true]) {
    const defaultHeader = await getPolicyHeader(isProduction, []);
    assert.ok(defaultHeader);
    assert.deepEqual(getDirectiveValues(defaultHeader, "img-src"), [
      "'self'",
      "data:",
      "https://images.unsplash.com",
    ]);

    const customHeader = await getPolicyHeader(isProduction, [
      "https://images.example.com",
      "https://static.example.net",
    ]);
    assert.ok(customHeader);
    assert.deepEqual(getDirectiveValues(customHeader, "img-src"), [
      "'self'",
      "data:",
      "https://images.unsplash.com",
      "https://images.example.com",
      "https://static.example.net",
    ]);
    assert.equal(
      getDirectiveValues(customHeader, "script-src").includes("'unsafe-inline'"),
      !isProduction,
    );
    assert.deepEqual(
      getDirectiveValues(customHeader, "connect-src"),
      isProduction ? ["'self'"] : ["'self'", "ws:", "wss:"],
    );
  }
});
