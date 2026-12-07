import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAdminCustomers } from "@/api/admin";
import { CustomersTab } from "./CustomersTab";

vi.mock("@/api/admin", () => ({
  fetchAdminCustomers: vi.fn(),
}));

describe("CustomersTab", () => {
  beforeEach(() => {
    vi.mocked(fetchAdminCustomers).mockResolvedValue({
      customers: [{
        id: 42,
        username: "member",
        email: "member@example.com",
        name: "Member",
        createdAt: "2026-01-01T00:00:00.000Z",
        orderCount: 2,
      }],
      total: 1,
      page: 1,
      pageSize: 25,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows customer totals and a searchable customer table", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={queryClient}>
        <CustomersTab />
      </QueryClientProvider>,
    );

    expect(await screen.findByTestId("customer-row-42")).toBeInTheDocument();
    expect(screen.getByText("Member")).toBeInTheDocument();
    expect(screen.getByText("member@example.com")).toBeInTheDocument();
    expect(screen.getByTestId("input-customer-search")).toBeInTheDocument();
  });
});
