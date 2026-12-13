import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import express from "express";
import test, { type TestContext } from "node:test";
import type {
  SiteSettingsAdminResponse,
  SiteSettingsResponse,
  SiteSettingsStoredData,
} from "../../../../lib/api-zod/src";
import { errorHandler } from "../../../middleware/errorHandler";
import { AppError, NotFoundError } from "../../../utils/errors";
import {
  createAdminSiteSettingsRouter,
  createPublicSiteSettingsRouter,
} from "./site-settings.router";

const responseBody: SiteSettingsResponse = {
  locale: "en",
  baseLocale: "uz",
  brand: { name: "Example", logoUrl: null },
  contact: { phone: null, email: null, address: null },
  footer: null,
  theme: {
    primaryColor: null,
    accentColor: null,
    backgroundColor: null,
    textColor: null,
  },
  localeOverrides: {},
};

const adminSettings: SiteSettingsAdminResponse = {
  baseLocale: "uz",
  settings: {
    brand: {},
    contact: {},
    footer: null,
    theme: {},
    localeOverrides: {},
  },
};

async function createHarness(
  t: TestContext,
  unknownHost = false,
  missingSettings = false,
) {
  const app = express();
  app.use("/api/site-settings", createPublicSiteSettingsRouter({
    async getPublic(host, locale) {
      if (unknownHost || host === "unknown.example.test") throw new NotFoundError("Site settings");
      if (missingSettings) {
        throw new AppError("Site settings not found", 404, "SETTINGS_NOT_FOUND");
      }
      return { ...responseBody, locale: locale ?? "uz" };
    },
  }));
  app.use(errorHandler);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

test("public route validates locale and returns host-varying cache headers", async (t) => {
  const url = await createHarness(t);
  const response = await fetch(`${url}/api/site-settings?locale=ru`, {
    headers: { host: "shop.example.test" },
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "public, max-age=300, s-maxage=300");
  assert.equal(response.headers.get("vary"), "Host");
  assert.deepEqual(await response.json(), { ...responseBody, locale: "ru" });

  const invalidLocale = await fetch(`${url}/api/site-settings?locale=fr`, {
    headers: { host: "shop.example.test" },
  });
  assert.equal(invalidLocale.status, 400);
});

test("public route returns 404 for an unknown tenant host", async (t) => {
  const url = await createHarness(t, true);
  const response = await fetch(`${url}/api/site-settings`, {
    headers: { host: "unknown.example.test" },
  });

  assert.equal(response.status, 404);
});

test("public route returns SETTINGS_NOT_FOUND when tenant settings are absent", async (t) => {
  const url = await createHarness(t, false, true);
  const response = await fetch(`${url}/api/site-settings`, {
    headers: { host: "shop.example.test" },
  });

  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, "SETTINGS_NOT_FOUND");
});

test("admin settings routes require the existing permission and return no-store data", async (t) => {
  const permissions: string[] = [];
  const calls: string[] = [];
  const app = express();
  app.use(express.json());
  app.use("/api/admin", createAdminSiteSettingsRouter({
    async getAdmin(host, userId) {
      assert.ok(host);
      assert.equal(userId, 42);
      calls.push("get");
      return adminSettings;
    },
    async saveAdmin(host, userId, input) {
      assert.ok(host);
      assert.equal(userId, 42);
      calls.push("save");
      assert.deepEqual(input, {
        brand: { name: "New name" },
        contact: {},
        footer: null,
        theme: {},
        localeOverrides: {},
      });
      return {
        ...adminSettings,
        settings: input,
      };
    },
  }, (permission) => {
    permissions.push(permission);
    return (req, _res, next) => {
      req.user = { id: 42, role: "admin", permissions: [permission], attributes: {} };
      next();
    };
  }));
  app.use(errorHandler);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api/admin/site-settings`;

  const getResponse = await fetch(url);
  assert.equal(getResponse.status, 200);
  assert.equal(getResponse.headers.get("cache-control"), "no-store");
  assert.deepEqual(await getResponse.json(), adminSettings);

  const update: SiteSettingsStoredData = {
    brand: { name: "New name" },
    contact: {},
    footer: null,
    theme: {},
    localeOverrides: {},
  };
  const putResponse = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(update),
  });
  assert.equal(putResponse.status, 200);
  assert.equal(putResponse.headers.get("cache-control"), "no-store");
  assert.deepEqual(await putResponse.json(), { ...adminSettings, settings: update });
  assert.deepEqual(calls, ["get", "save"]);
  assert.deepEqual(permissions, ["store.settings.manage"]);
});

test("admin settings route rejects invalid input without saving", async (t) => {
  let saved = false;
  const app = express();
  app.use(express.json());
  app.use("/api/admin", createAdminSiteSettingsRouter({
    async getAdmin() { return adminSettings; },
    async saveAdmin() {
      saved = true;
      return adminSettings;
    },
  }, () => (req, _res, next) => {
    req.user = { id: 42, role: "admin", permissions: ["store.settings.manage"], attributes: {} };
    next();
  }));
  app.use(errorHandler);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  const response = await fetch(`http://127.0.0.1:${address.port}/api/admin/site-settings`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ brand: { unexpected: "field" } }),
  });

  assert.equal(response.status, 400);
  assert.equal(saved, false);
});
