import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@shared/routes";
import { ApiResponseError } from "@/api/http";
import { fetchPublicSiteSettings } from "./store-settings.api";

const apiMocks = vi.hoisted(() => ({
  apiFetchJson: vi.fn(),
  apiRequestJson: vi.fn(),
}));

vi.mock("@/api/http", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/api/http")>(),
  ...apiMocks,
}));

const siteSettings = {
  locale: "ru" as const,
  baseLocale: "uz" as const,
  brand: { name: "Tenant Store", logoUrl: null },
  contact: {
    phone: "+998 90 000 00 00",
    email: null,
    address: "Tashkent",
    deliveryInstructions: "Delivery details",
    paymentInstructions: "Payment details",
  },
  footer: null,
  theme: {
    primaryColor: null,
    accentColor: null,
    backgroundColor: null,
    textColor: null,
  },
  localeOverrides: {},
};

const legacySettings = {
  storeName: "Legacy Store",
  baseCurrency: "UZS",
  contactPhone: "+998 90 111 11 11",
  contactEmail: "legacy@example.com",
  businessAddress: "Legacy address",
  deliveryInstructions: "Legacy delivery details",
  paymentInstructions: "Legacy payment details",
  footerConfig: null,
};

afterEach(() => {
  vi.clearAllMocks();
});

describe("fetchPublicSiteSettings", () => {
  it("requests the selected locale from the new endpoint", async () => {
    apiMocks.apiFetchJson.mockResolvedValue(siteSettings);

    await expect(fetchPublicSiteSettings("ru")).resolves.toEqual({
      ...siteSettings,
      source: "new",
    });
    expect(apiMocks.apiFetchJson).toHaveBeenCalledOnce();
    expect(apiMocks.apiFetchJson).toHaveBeenCalledWith(
      `${api.siteSettings.get.path}?locale=ru`,
      api.siteSettings.get.responses[200],
    );
  });

  it("falls back to legacy settings when the new endpoint returns SETTINGS_NOT_FOUND", async () => {
    apiMocks.apiFetchJson
      .mockRejectedValueOnce(new ApiResponseError(404, "SETTINGS_NOT_FOUND", "Not found"))
      .mockResolvedValueOnce(legacySettings);

    await expect(fetchPublicSiteSettings("en")).resolves.toEqual({
      source: "legacy",
      locale: "en",
      baseLocale: "en",
      brand: { name: "Legacy Store", logoUrl: null },
      contact: {
        phone: "+998 90 111 11 11",
        email: "legacy@example.com",
        address: "Legacy address",
        deliveryInstructions: "Legacy delivery details",
        paymentInstructions: "Legacy payment details",
      },
      footer: null,
      theme: {
        primaryColor: null,
        accentColor: null,
        backgroundColor: null,
        textColor: null,
      },
      localeOverrides: {},
    });
    expect(apiMocks.apiFetchJson).toHaveBeenNthCalledWith(
      1,
      `${api.siteSettings.get.path}?locale=en`,
      api.siteSettings.get.responses[200],
    );
    expect(apiMocks.apiFetchJson).toHaveBeenNthCalledWith(
      2,
      api.products.store.settings.path,
      api.products.store.settings.responses[200],
    );
  });

  it("returns an empty unbranded fallback when legacy settings also fail", async () => {
    apiMocks.apiFetchJson
      .mockRejectedValueOnce(new ApiResponseError(404, "SETTINGS_NOT_FOUND", "Not found"))
      .mockRejectedValueOnce(new Error("Legacy endpoint unavailable"));

    await expect(fetchPublicSiteSettings("uz")).resolves.toMatchObject({
      source: "fallback",
      locale: "uz",
      brand: { name: null, logoUrl: null },
      footer: null,
    });
  });

  it("does not fall back for other new-endpoint errors", async () => {
    apiMocks.apiFetchJson.mockRejectedValueOnce(
      new ApiResponseError(500, "INTERNAL_ERROR", "Server error"),
    );

    await expect(fetchPublicSiteSettings("uz")).rejects.toThrow("Server error");
    expect(apiMocks.apiFetchJson).toHaveBeenCalledOnce();
  });
});
