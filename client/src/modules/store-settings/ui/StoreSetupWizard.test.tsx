import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreSettingsUpdate } from "@shared/routes";
import { StoreSetupWizard } from "./StoreSetupWizard";

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  complete: vi.fn(),
}));

let queryClient: QueryClient | undefined;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/api/products", () => ({
  fetchFurnitureCollection: vi.fn().mockResolvedValue({
    items: [],
    nextCursor: null,
    total: 0,
  }),
}));

vi.mock("../application/use-store-settings", () => {
  const data = {
    baseCurrency: "UZS",
    storeName: null,
    contactPhone: null,
    contactEmail: null,
    businessAddress: null,
    deliveryInstructions: null,
    paymentInstructions: null,
    setupCompletedAt: null,
    hasProducts: false,
  };
  return {
    useAdminStoreSettings: () => ({
      data,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    }),
    useSaveAdminStoreSettings: () => ({
      mutate: mocks.save,
      isPending: false,
      isError: false,
    }),
    useCompleteAdminStoreSetup: () => ({
      mutate: mocks.complete,
      isPending: false,
      isError: false,
    }),
  };
});

function renderWizard() {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <StoreSetupWizard onOpenProducts={vi.fn()} />
    </QueryClientProvider>,
  );
}

describe("StoreSetupWizard", () => {
  beforeEach(() => {
    mocks.save.mockImplementation(
      (_input: StoreSettingsUpdate, options?: { onSuccess?: () => void }) =>
        options?.onSuccess?.(),
    );
    mocks.complete.mockReset();
  });

  afterEach(() => {
    cleanup();
    queryClient?.clear();
    queryClient = undefined;
    vi.clearAllMocks();
  });

  it("saves business and fulfillment details, then blocks completion without a product", async () => {
    renderWizard();

    fireEvent.change(await screen.findByLabelText("storeSetup.storeName"), {
      target: { value: "Sample Store" },
    });
    fireEvent.change(screen.getByLabelText("storeSetup.phone"), {
      target: { value: "+998901234567" },
    });
    fireEvent.click(screen.getByRole("button", { name: "storeSetup.saveContinue" }));

    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        storeName: "Sample Store",
        contactPhone: "+998901234567",
      }),
      expect.any(Object),
    ));
    expect(await screen.findByRole("heading", { name: "storeSetup.fulfillmentTitle" }))
      .toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("storeSetup.deliveryInstructions"), {
      target: { value: "Delivery details are confirmed after checkout." },
    });
    fireEvent.click(screen.getByRole("button", { name: "storeSetup.saveContinue" }));

    expect(await screen.findByText("storeSetup.productNeeded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "storeSetup.finish" })).toBeDisabled();
    expect(mocks.complete).not.toHaveBeenCalled();
  });
});
