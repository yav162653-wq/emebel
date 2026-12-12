import assert from "node:assert/strict";
import test from "node:test";
import {
  createStoreSettingsService,
} from "./store-settings.service";
import type {
  StoreSettings,
  StoreSettingsUpdate,
} from "../domain/store-settings.entity";

function createRepository({
  settings = null as StoreSettings | null,
  productCount = 0,
}: {
  settings?: StoreSettings | null;
  productCount?: number;
} = {}) {
  let savedSettings = settings;
  let savedInput: unknown;
  let completedAt: Date | null = null;
  return {
    repository: {
      find: async () => savedSettings,
      save: async (input: StoreSettingsUpdate) => {
        savedInput = input;
        savedSettings = {
          ...input,
          footerConfig: input.footerConfig ?? savedSettings?.footerConfig ?? null,
          setupCompletedAt: savedSettings?.setupCompletedAt ?? null,
        };
        return savedSettings;
      },
      countProducts: async () => productCount,
      completeSetup: async (at: Date) => {
        completedAt = at;
        if (savedSettings) savedSettings = { ...savedSettings, setupCompletedAt: at };
      },
    },
    getSavedInput: () => savedInput,
    getCompletedAt: () => completedAt,
  };
}

test("public settings return only public profile fields and safe empty defaults", async () => {
  const harness = createRepository();
  const service = createStoreSettingsService({ repository: harness.repository });

  assert.deepEqual(await service.getPublic(), {
    baseCurrency: "UZS",
    storeName: null,
    contactPhone: null,
    contactEmail: null,
    businessAddress: null,
    deliveryInstructions: null,
    paymentInstructions: null,
    footerConfig: null,
  });
});

test("saving setup normalizes empty optional values and reports whether products exist", async () => {
  const harness = createRepository({ productCount: 1 });
  const service = createStoreSettingsService({ repository: harness.repository });

  const saved = await service.save({
    baseCurrency: "UZS",
    storeName: "Example Store",
    contactPhone: "+998 90 000 00 00",
    contactEmail: "",
    businessAddress: "",
    deliveryInstructions: "",
    paymentInstructions: "Payment is arranged after order confirmation.",
  });

  assert.equal(saved.hasProducts, true);
  assert.equal(saved.contactEmail, null);
  assert.deepEqual(harness.getSavedInput(), {
    baseCurrency: "UZS",
    storeName: "Example Store",
    contactPhone: "+998 90 000 00 00",
    contactEmail: null,
    businessAddress: null,
    deliveryInstructions: null,
    paymentInstructions: "Payment is arranged after order confirmation.",
  });
});

test("setup completion requires saved contact information and an existing product", async () => {
  const harness = createRepository();
  const service = createStoreSettingsService({ repository: harness.repository });

  await assert.rejects(service.completeSetup(), (error: unknown) =>
    error instanceof Error && error.message.includes("Complete store details"));
  assert.equal(harness.getCompletedAt(), null);
});

test("setup completion records a timestamp once required details and a product exist", async () => {
  const fixedNow = new Date("2026-12-09T12:00:00.000Z");
  const harness = createRepository({
    settings: {
      baseCurrency: "UZS",
      storeName: "Example Store",
      contactPhone: "+998 90 000 00 00",
      contactEmail: null,
      businessAddress: null,
      deliveryInstructions: null,
      paymentInstructions: null,
      footerConfig: null,
      setupCompletedAt: null,
    },
    productCount: 1,
  });
  const service = createStoreSettingsService({
    repository: harness.repository,
    now: () => fixedNow,
  });

  const result = await service.completeSetup();
  assert.equal(result.setupCompletedAt, fixedNow);
  assert.equal(result.hasProducts, true);
  assert.equal(harness.getCompletedAt(), fixedNow);
});
