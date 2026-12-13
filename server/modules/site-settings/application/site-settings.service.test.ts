import assert from "node:assert/strict";
import test from "node:test";
import type { SiteSettingsLocale, SiteSettingsResponse } from "../../../../lib/api-zod/src";
import { NotFoundError } from "../../../utils/errors";
import type {
  SiteSettingsRecord,
  SiteSettingsRepository,
} from "../domain/site-settings.repository";
import {
  createSiteSettingsService,
  SITE_SETTINGS_CACHE_TTL_SECONDS,
  type SiteSettingsCache,
} from "./site-settings.service";

const storedSettings: SiteSettingsRecord = {
  brand: { name: "Base brand", logoUrl: null },
  contact: {
    phone: "+998 90 000 00 00",
    email: null,
    address: "Tashkent",
    deliveryInstructions: "Delivery details",
    paymentInstructions: "Payment details",
  },
  footer: {
    sections: { links: true, contact: true, social: false },
    socialLinks: { instagram: "", telegram: "", facebook: "" },
  },
  theme: { primaryColor: "#112233", accentColor: null, backgroundColor: null, textColor: null },
  localeOverrides: {
    en: {
      brand: { name: "" },
      contact: { phone: "+1 555 0100" },
      footer: { sections: { social: true } },
      theme: { primaryColor: "#aabbcc" },
    },
  },
};

function createRepository(
  settings: SiteSettingsRecord | null = storedSettings,
  baseLocale: SiteSettingsLocale = "ru",
): SiteSettingsRepository & { calls: { domain?: string; settings: number } } {
  const calls: { domain?: string; settings: number } = { settings: 0 };
  return {
    calls,
    async findTenantByDomain(domain) {
      calls.domain = domain;
      return domain === "shop.example.test"
        ? { id: "org-1", baseLocale }
        : null;
    },
    async findSettings(organizationId) {
      assert.equal(organizationId, "org-1");
      calls.settings += 1;
      return settings;
    },
  };
}

test("resolves host and locale overrides, falling back to base values, and caches for 300 seconds", async () => {
  const repository = createRepository();
  const cacheWrites: Array<{ key: string; value: string; ttlSeconds: number }> = [];
  const cache: SiteSettingsCache = {
    async get() { return null; },
    async set(key, value, ttlSeconds) {
      cacheWrites.push({ key, value, ttlSeconds });
    },
  };
  const service = createSiteSettingsService({
    repository,
    cache,
    onCacheError: (operation, error) => {
      throw new Error(`Unexpected cache ${operation} error`, { cause: error });
    },
  });

  const response = await service.getPublic("SHOP.EXAMPLE.TEST.:8443", "en");

  assert.equal(repository.calls.domain, "shop.example.test");
  assert.deepEqual(response, {
    locale: "en",
    baseLocale: "ru",
    brand: { name: "Base brand", logoUrl: null },
    contact: {
      phone: "+1 555 0100",
      email: null,
      address: "Tashkent",
      deliveryInstructions: "Delivery details",
      paymentInstructions: "Payment details",
    },
    footer: {
      sections: { links: true, contact: true, social: true },
      socialLinks: { instagram: "", telegram: "", facebook: "" },
    },
    theme: {
      primaryColor: "#aabbcc",
      accentColor: null,
      backgroundColor: null,
      textColor: null,
    },
    localeOverrides: storedSettings.localeOverrides,
  });
  assert.equal(cacheWrites.length, 1);
  assert.equal(cacheWrites[0].key, "org-1:en");
  assert.equal(cacheWrites[0].ttlSeconds, SITE_SETTINGS_CACHE_TTL_SECONDS);
  assert.equal(cacheWrites[0].ttlSeconds, 300);
  assert.deepEqual(JSON.parse(cacheWrites[0].value), response);
});

test("uses the organization's base locale when no locale is requested and returns empty settings when absent", async () => {
  const repository = createRepository(null, "uz");
  const service = createSiteSettingsService({
    repository,
    onCacheError: () => assert.fail("Cache is not configured"),
  });

  const response = await service.getPublic("shop.example.test");

  assert.equal(response.locale, "uz");
  assert.equal(response.baseLocale, "uz");
  assert.deepEqual(response.brand, { name: null, logoUrl: null });
  assert.deepEqual(response.contact, {
    phone: null,
    email: null,
    address: null,
    deliveryInstructions: null,
    paymentInstructions: null,
  });
  assert.equal(response.footer, null);
});

test("does not serve tenant settings for unknown or malformed hosts", async () => {
  const repository = createRepository();
  const service = createSiteSettingsService({
    repository,
    onCacheError: () => assert.fail("Cache is not configured"),
  });

  await assert.rejects(
    () => service.getPublic("unknown.example.test"),
    NotFoundError,
  );
  await assert.rejects(
    () => service.getPublic("shop.example.test/path"),
    /valid Host header/,
  );
  assert.equal(repository.calls.settings, 0);
});

test("cache read failure is logged and falls through to the database", async () => {
  const repository = createRepository();
  const failures: string[] = [];
  const cache: SiteSettingsCache = {
    async get() { throw new Error("valkey offline"); },
    async set() { throw new Error("valkey offline"); },
  };
  const service = createSiteSettingsService({
    repository,
    cache,
    onCacheError: (operation) => failures.push(operation),
  });

  const response = await service.getPublic("shop.example.test", "ru");

  assert.equal(response.brand.name, "Base brand");
  assert.deepEqual(failures, ["read", "write"]);
  assert.equal(repository.calls.settings, 1);
});
