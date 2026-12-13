import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StorefrontStoreInfo } from "./StorefrontStoreInfo";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../application/use-store-settings", () => ({
  useSiteSettings: () => ({
    data: {
      locale: "en",
      baseLocale: "uz",
      brand: { name: "Sample Store", logoUrl: null },
      contact: {
        phone: "+998901234567",
        email: "hello@example.com",
        address: "Tashkent",
        deliveryInstructions: "Delivery details are confirmed after checkout.",
        paymentInstructions: "Payment is handled at checkout.",
      },
      footer: null,
      theme: {
        primaryColor: null,
        accentColor: null,
        backgroundColor: null,
        textColor: null,
      },
      localeOverrides: {},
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
