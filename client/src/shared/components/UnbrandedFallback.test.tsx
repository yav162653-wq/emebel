import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Footer } from "./Footer";
import { StoreBrandName } from "./StoreBrandName";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/modules/store-settings/application/use-store-settings", () => ({
  useSiteSettings: () => ({
    data: {
      source: "fallback",
      brand: { name: null, logoUrl: null },
      contact: null,
      footer: null,
    },
  }),
}));

describe("unbranded settings fallback", () => {
  afterEach(cleanup);

  it("omits the default brand name and footer when both settings endpoints fail", () => {
    const { container } = render(
      <>
        <StoreBrandName />
        <Footer />
      </>,
    );

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByTestId("site-footer")).not.toBeInTheDocument();
  });
});
