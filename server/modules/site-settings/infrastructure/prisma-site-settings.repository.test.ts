import assert from "node:assert/strict";
import test from "node:test";
import { PrismaSiteSettingsRepository } from "./prisma-site-settings.repository";

test("admin tenant lookup requires an active membership matching both user and host", async () => {
  const calls: unknown[] = [];
  const repository = new PrismaSiteSettingsRepository({
    organization: {
      findUnique: async () => null,
    },
    membership: {
      findFirst: async (query) => {
        calls.push(query);
        return {
          organization: { id: "org-1", baseLocale: "ru" },
        };
      },
    },
    siteSettings: {
      findUnique: async () => null,
      upsert: async () => {
        throw new Error("Not called");
      },
    },
  } as never);

  assert.deepEqual(
    await repository.findAdminTenantByDomain("shop.example.test", 42),
    { id: "org-1", baseLocale: "ru" },
  );
  assert.deepEqual(calls, [{
    where: {
      userId: 42,
      status: "active",
      organization: { domain: "shop.example.test" },
    },
    select: {
      organization: { select: { id: true, baseLocale: true } },
    },
  }]);
});

test("admin tenant lookup returns no tenant when the membership is missing", async () => {
  const repository = new PrismaSiteSettingsRepository({
    organization: { findUnique: async () => null },
    membership: { findFirst: async () => null },
    siteSettings: {
      findUnique: async () => null,
      upsert: async () => {
        throw new Error("Not called");
      },
    },
  } as never);

  assert.equal(await repository.findAdminTenantByDomain("shop.example.test", 42), null);
});
