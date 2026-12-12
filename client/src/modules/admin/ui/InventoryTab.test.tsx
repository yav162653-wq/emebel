import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import {
  fetchAdminInventory,
  fetchAdminLowStock,
  fetchAdminOutOfStock,
} from "@/api/admin";
import { InventoryTab } from "./InventoryTab";

vi.mock("@/api/admin", () => ({
  fetchAdminInventory: vi.fn(),
  fetchAdminLowStock: vi.fn(),
  fetchAdminOutOfStock: vi.fn(),
}));

describe("InventoryTab", () => {
  beforeEach(() => {
    vi.mocked(fetchAdminInventory).mockResolvedValue([
      { id: 8, name: "Chair", stock: 2, priceCents: 12500, currency: "USD" },
    ]);
    vi.mocked(fetchAdminLowStock).mockResolvedValue([
      { id: 8, name: "Chair", stock: 2, priceCents: 12500, currency: "USD", threshold: 5 },
    ]);
    vi.mocked(fetchAdminOutOfStock).mockResolvedValue([
      { id: 9, name: "Lamp", priceCents: 5000, currency: "USD" },
    ]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows inventory totals and the three stock tables", async () => {
    await i18n.changeLanguage("en");
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <InventoryTab />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId("inventory-row-8")).toBeInTheDocument();
    expect(screen.getByTestId("low-stock-row-8")).toHaveTextContent(/2\s*\/\s*5/);
    expect(screen.getByTestId("out-of-stock-row-9")).toHaveTextContent("Lamp");
    expect(screen.getByText("Total products")).toBeInTheDocument();
    expect(screen.getAllByText("Low stock").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Out of stock").length).toBeGreaterThan(0);
  });
});
