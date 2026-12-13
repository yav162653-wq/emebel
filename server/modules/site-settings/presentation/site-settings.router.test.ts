import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import express from "express";
import test, { type TestContext } from "node:test";
import type { SiteSettingsResponse } from "../../../../lib/api-zod/src";
import { errorHandler } from "../../../middleware/errorHandler";
import { AppError, NotFoundError } from "../../../utils/errors";
import { createPublicSiteSettingsRouter } from "./site-settings.router";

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
