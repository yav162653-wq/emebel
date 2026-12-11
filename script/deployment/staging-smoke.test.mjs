import assert from "node:assert/strict";
import test from "node:test";
import { runStagingSmoke } from "./staging-smoke.mjs";

function createFetcher({ failPath, failResponse } = {}) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const path = `${url.pathname}${url.search}`;
    const headers = init.headers ?? {};
    calls.push({
      path,
      cookie: headers.cookie,
      origin: headers.origin,
      csrfToken: headers["x-csrf-token"],
    });
    if (path === failPath) return failResponse ?? new Response("failed", { status: 503 });
    if (path === "/api/csrf-token") {
      const cookie = headers.cookie ?? "connect.sid=prelogin";
      const token = cookie === "connect.sid=smoke" ? "logout-csrf-token" : "login-csrf-token";
      return Response.json({ token }, { headers: { "set-cookie": `${cookie}; Path=/; HttpOnly` } });
    }
    if (path === "/api/auth/login") {
      if (!headers.cookie || !headers.origin || headers["x-csrf-token"] !== "login-csrf-token") {
        return new Response("forbidden", { status: 403 });
      }
      return new Response("{}", { status: 200, headers: { "set-cookie": "identity.refresh=token; Path=/api/auth/sessions/refresh; HttpOnly, connect.sid=smoke; Path=/; HttpOnly" } });
    }
    if (path === "/api/auth/me" && calls.filter((call) => call.path === path).length > 1) {
      return new Response("unauthorized", { status: 401 });
    }
    if (path === "/api/auth/logout") {
      if (!headers.cookie || !headers.origin || headers["x-csrf-token"] !== "logout-csrf-token") {
        return new Response("forbidden", { status: 403 });
      }
      return new Response("{}", { status: 200 });
    }
    if (path === "/api/auth/me") return new Response("{}", { status: 200 });
    if (path.startsWith("/api/products")) return Response.json({ items: [], total: 0 });
    return Response.json({ status: "ok" });
  };
  return { calls, fetcher };
}

test("staging smoke checks cover health, readiness, catalog, and authenticated login lifecycle", async () => {
  const { calls, fetcher } = createFetcher();
  await runStagingSmoke({
    baseUrl: "https://staging.example.test",
    username: "smoke-user",
    password: "smoke-password",
    fetcher,
  });

  assert.deepEqual(calls.map(({ path }) => path), [
    "/api/health",
    "/api/ready",
    "/api/products?limit=1",
    "/api/csrf-token",
    "/api/auth/login",
    "/api/auth/me",
    "/api/csrf-token",
    "/api/auth/logout",
    "/api/auth/me",
  ]);
  assert.equal(calls[4].cookie, "connect.sid=prelogin");
  assert.equal(calls[4].origin, "https://staging.example.test");
  assert.equal(calls[4].csrfToken, "login-csrf-token");
  assert.equal(calls[5].cookie, "connect.sid=smoke");
  assert.equal(calls[7].cookie, "connect.sid=smoke");
  assert.equal(calls[7].origin, "https://staging.example.test");
  assert.equal(calls[7].csrfToken, "logout-csrf-token");
  assert.equal(calls[8].cookie, "connect.sid=smoke");
});

test("a failed catalog or health endpoint fails the smoke check", async () => {
  const { fetcher } = createFetcher({ failPath: "/api/products?limit=1" });
  await assert.rejects(
    runStagingSmoke({
      baseUrl: "https://staging.example.test",
      username: "smoke-user",
      password: "smoke-password",
      fetcher,
    }),
    /Product catalog smoke check expected HTTP 200, received 503/,
  );
});

test("failed JSON smoke responses expose only a safe code and request ID", async () => {
  const { fetcher } = createFetcher({
    failPath: "/api/products?limit=1",
    failResponse: Response.json({
      error: "sensitive internal details",
      code: "INTERNAL_ERROR",
      requestId: "body-request-id",
    }, {
      status: 500,
      headers: { "x-request-id": "header-request-id" },
    }),
  });

  await assert.rejects(
    runStagingSmoke({
      baseUrl: "https://staging.example.test",
      username: "smoke-user",
      password: "smoke-password",
      fetcher,
    }),
    (error) => {
      assert.equal(
        error.message,
        "Product catalog smoke check expected HTTP 200, received 500 (code=INTERNAL_ERROR, requestId=header-request-id).",
      );
      assert.doesNotMatch(error.message, /sensitive internal details|body-request-id/);
      return true;
    },
  );
});

test("non-HTTPS staging origins are rejected", async () => {
  await assert.rejects(
    runStagingSmoke({
      baseUrl: "http://staging.example.test",
      username: "smoke-user",
      password: "smoke-password",
    }),
    /require HTTPS/,
  );
});
