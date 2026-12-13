import assert from "node:assert/strict";
import test from "node:test";
import { createValkeySiteSettingsCache } from "./valkey-site-settings-cache";

test("Valkey adapter namespaces keys and sets the requested expiry", async () => {
  const calls: Array<{ key: string; value?: string; ttl?: number }> = [];
  const cache = createValkeySiteSettingsCache({
    async get(key) {
      calls.push({ key });
      return "cached";
    },
    async set(key, value, options) {
      calls.push({ key, value, ttl: options.EX });
      return "OK";
    },
    async del(key) {
      calls.push({ key });
      return 1;
    },
  }, "emebel:test:site-settings");

  assert.equal(await cache.get("org-1:en"), "cached");
  await cache.set("org-1:en", "payload", 300);
  await cache.delete("org-1:en");
  assert.deepEqual(calls, [
    { key: "emebel:test:site-settings:org-1:en" },
    { key: "emebel:test:site-settings:org-1:en", value: "payload", ttl: 300 },
    { key: "emebel:test:site-settings:org-1:en" },
  ]);
});
