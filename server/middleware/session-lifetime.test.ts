import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import session from "express-session";
import { sessionLifetimeMiddleware } from "./session-lifetime";
import { SESSION_ABSOLUTE_TIMEOUT_MS } from "../config/session-policy";
import { requireAuth } from "./auth";
import { errorHandler } from "./errorHandler";
import { logger } from "../config/logger";
import { AppError } from "../utils/errors";

test("session absolute lifetime expires an authenticated session", async (t) => {
  const app = express();
  app.use(session({
    secret: "session-lifetime-test-secret-long-enough",
    resave: false,
    saveUninitialized: false,
  }));
  app.use(sessionLifetimeMiddleware);
  app.get("/seed-expired", (req, res, next) => {
    req.session.userId = 42;
    req.session.authenticatedAt = Date.now() - SESSION_ABSOLUTE_TIMEOUT_MS - 1;
    req.session.save((error) => error ? next(error) : res.sendStatus(204));
  });
  app.get("/private", requireAuth, (_req, res) => res.sendStatus(204));
  app.use(errorHandler);

  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.close();
    await once(server, "close");
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const seeded = await fetch(`${baseUrl}/seed-expired`);
  assert.equal(seeded.status, 204);
  const cookie = seeded.headers.get("set-cookie")?.split(";", 1)[0];
  assert.ok(cookie);

  const response = await fetch(`${baseUrl}/private`, {
    headers: { cookie },
  });

  assert.equal(response.status, 401);
  assert.match(response.headers.get("set-cookie") ?? "", /connect\.sid=;/);
});

test("production error handler logs stacks internally without returning them", async (t) => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  t.after(() => {
    if (previousNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousNodeEnv;
    }
  });

  const unknownError = new Error("unknown-error-canary");
  const operationalError = new AppError("operational-error-canary", 500);
  const errorLog = t.mock.method(logger, "error", () => undefined);
  const app = express();
  app.get("/unknown-error", (_req, _res, next) => next(unknownError));
  app.get("/operational-error", (_req, _res, next) => next(operationalError));
  app.use(errorHandler);

  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");

  for (const [path, error] of [
    ["/unknown-error", unknownError],
    ["/operational-error", operationalError],
  ] as const) {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
    const body = await response.text();
    assert.equal(response.status, 500);
    assert.ok(error.stack);
    assert.equal(body.includes(error.stack), false);

    const call = errorLog.mock.calls.at(-1);
    assert.ok(call);
    const fields = call.arguments[0];
    assert.ok(typeof fields === "object" && fields !== null);
    assert.equal((fields as Record<string, unknown>)["stack"], error.stack);
  }
});
