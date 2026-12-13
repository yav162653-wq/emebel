import type { ReactNode } from "react";
import { cleanup, renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteSettingsResponse } from "@shared/routes";
import { api } from "@shared/routes";
import i18n from "@/lib/i18n";
import {
  useSaveAdminStoreSettings,
  useSiteSettings,
} from "./use-store-settings";

const settingsApi = vi.hoisted(() => ({
  fetchAdminStoreSettings: vi.fn(),
  fetchPublicSiteSettings: vi.fn(),
  updateAdminStoreSettings: vi.fn(),
  completeAdminStoreSetup: vi.fn(),
}));

vi.mock("../infrastructure/store-settings.api", () => settingsApi);

const baseSettings: SiteSettingsResponse = {
  locale: "en",
  baseLocale: "uz",
  brand: { name: "Tenant Store", logoUrl: null },
  contact: {
    phone: null,
    email: null,
    address: null,
    deliveryInstructions: null,
    paymentInstructions: null,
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

let queryClient: QueryClient;

function createWrapper() {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <I18nextProvider i18n={i18n}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </I18nextProvider>
    );
  };
}

beforeEach(async () => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  settingsApi.fetchPublicSiteSettings.mockImplementation(
    async (locale: SiteSettingsResponse["locale"] | undefined) => ({
      ...baseSettings,
      locale: locale ?? "uz",
    }),
  );
  settingsApi.updateAdminStoreSettings.mockResolvedValue(undefined);
  await i18n.changeLanguage("en");
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.clearAllMocks();
});

describe("useSiteSettings", () => {
  it("refetches for a new locale and reuses the cached result when switching back", async () => {
    const { result } = renderHook(() => useSiteSettings(), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.data?.locale).toBe("en"));
    await act(async () => {
      await i18n.changeLanguage("ru");
    });
    await waitFor(() => expect(result.current.data?.locale).toBe("ru"));

    expect(settingsApi.fetchPublicSiteSettings).toHaveBeenCalledTimes(2);
    expect(settingsApi.fetchPublicSiteSettings).toHaveBeenNthCalledWith(1, "en");
    expect(settingsApi.fetchPublicSiteSettings).toHaveBeenNthCalledWith(2, "ru");

    await act(async () => {
      await i18n.changeLanguage("en");
    });
    await waitFor(() => expect(result.current.data?.locale).toBe("en"));
    expect(settingsApi.fetchPublicSiteSettings).toHaveBeenCalledTimes(2);
    expect(queryClient.getQueryData([api.siteSettings.get.path, "ru"])).toMatchObject({
      locale: "ru",
    });
  });

  it("invalidates site settings when the legacy admin settings are saved", async () => {
    const invalidateQueries = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useSaveAdminStoreSettings(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        baseCurrency: "UZS",
        storeName: "Tenant Store",
        contactPhone: "",
        contactEmail: "",
        businessAddress: "",
        deliveryInstructions: "",
        paymentInstructions: "",
      });
    });

    expect(invalidateQueries).toHaveBeenCalledWith({
      queryKey: [api.siteSettings.get.path],
    });
  });
});
