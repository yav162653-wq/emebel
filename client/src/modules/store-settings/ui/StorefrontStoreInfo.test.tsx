import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StorefrontStoreInfo } from "./StorefrontStoreInfo";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../application/use-store-settings", () => ({
  usePublicStoreSettings: () => ({
    data: {
      storeName: "Sample Store",
      contactPhone: "+998901234567",
      contactEmail: "hello@example.com",
      businessAddress: "Tashkent",
      deliveryInstructions: "Delivery details are confirmed after checkout.",
      paymentInstructions: "Payment is handled at checkout.",
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

describe("StorefrontStoreInfo", () => {
  afterEach(cleanup);

  it("shows configured public store and ordering details", () => {
    render(<StorefrontStoreInfo />);

    expect(screen.getByRole("heading", { name: "Sample Store" })).toBeInTheDocument();
    expect(screen.getByText("+998901234567")).toBeInTheDocument();
    expect(screen.getByText("hello@example.com")).toBeInTheDocument();
    expect(screen.getByText("Delivery details are confirmed after checkout.")).toBeInTheDocument();
    expect(screen.getByText("Payment is handled at checkout.")).toBeInTheDocument();
  });
});
