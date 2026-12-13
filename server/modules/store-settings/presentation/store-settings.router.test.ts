import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import express from "express";
import test, { type TestContext } from "node:test";
import { DomainError } from "../../../../packages/kernel/src";
import { errorHandler } from "../../../middleware/errorHandler";
import type { StoreSettingsService } from "../application/store-settings.service";
import {
  createAdminStoreSettingsRouter,
  createPublicStoreSettingsRouter,
} from "./store-settings.router";

const publicSettings = {
  baseCurrency: "UZS",
  storeName: "Example Store",
  contactPhone: null,
  contactEmail: "hello@example.com",
  businessAddress: null,
  deliveryInstructions: "Delivery details are confirmed after checkout.",
  paymentInstructions: null,
  footerConfig: null,
};

async function createHarness(t: TestContext, service: StoreSettingsService) {
  const app = express();
  app.use(express.json());
  app.use("/api/store", createPublicStoreSettingsRouter(service));
  app.use(
    "/api/admin",
    createAdminStoreSettingsRouter(service, () => (_req, _res, next) => next()),
  );
  app.use(errorHandler);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { server: server as Server, url: `http://127.0.0.1:${address.port}` };
}

function createService(): StoreSettingsService {
  return {
    getPublic: async () => publicSettings,
    getAdmin: async () => ({ ...publicSettings, setupCompletedAt: null, hasProducts: false }),
    save: async (input) => ({
      ...publicSettings,
      ...input,
      setupCompletedAt: null,
      hasProducts: true,
    }),
    completeSetup: async () => {
      throw new DomainError("STORE_SETUP_INCOMPLETE", "Add a product before finishing setup");
    },
  };
}

test("public store settings expose only storefront fields", async (t) => {
  const { url } = await createHarness(t, createService());
  const response = await fetch(`${url}/api/store/settings`);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-deprecated"), "use /api/site-settings");
  assert.deepEqual(await response.json(), publicSettings);
});

test("admin setup validates input and maps incomplete completion to 400", async (t) => {
  const { url } = await createHarness(t, createService());
  const settings = await fetch(`${url}/api/admin/settings`);
  assert.equal(settings.status, 200);
  assert.deepEqual(await settings.json(), {
    ...publicSettings,
    setupCompletedAt: null,
    hasProducts: false,
  });

  const invalid = await fetch(`${url}/api/admin/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      storeName: " ",
      contactPhone: "",
      contactEmail: "",
      businessAddress: "",
      deliveryInstructions: "",
      paymentInstructions: "",
    }),
  });
  assert.equal(invalid.status, 400);

  const incomplete = await fetch(`${url}/api/admin/settings/complete`, { method: "POST" });
  assert.equal(incomplete.status, 400);
  assert.equal((await incomplete.json()).code, "STORE_SETUP_INCOMPLETE");
});
