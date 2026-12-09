import assert from "node:assert/strict";
import test from "node:test";
import { runStagingSmoke } from "./staging-smoke.mjs";

function createFetcher({ failPath } = {}) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    const path = `${url.pathname}${url.search}`;
    calls.push({ path, cookie: init.headers?.cookie });
    if (path === failPath) return new Response("failed", { status: 503 });
    if (path === "/api/auth/login") {
      return new Response("{}", { status: 200, headers: { "set-cookie": "identity.refresh=token; Path=/api/auth/sessions/refresh; HttpOnly, connect.sid=smoke; Path=/; HttpOnly" } });
    }
    if (path === "/api/auth/me" && calls.filter((call) => call.path === path).length > 1) {
      return new Response("unauthorized", { status: 401 });
    }
    if (path === "/api/auth/logout") return new Response("{}", { status: 200 });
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
    "/api/auth/login",
    "/api/auth/me",
    "/api/auth/logout",
    "/api/auth/me",
  ]);
  assert.equal(calls[4].cookie, "connect.sid=smoke");
  assert.equal(calls[6].cookie, "connect.sid=smoke");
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
