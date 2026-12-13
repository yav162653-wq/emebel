import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotConfiguredWarning } from "./NotConfiguredWarning";

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: mocks.useAuth,
}));

describe("NotConfiguredWarning", () => {
  afterEach(cleanup);

  it("shows a localized warning and the section's admin route to authorized admins", () => {
    mocks.useAuth.mockReturnValue({
      user: { permissions: ["store.settings.manage"] },
    });

    render(<NotConfiguredWarning field="contact" />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "siteSettingsAdmin.notConfigured.contact",
    );
    expect(screen.getByRole("link", { name: "siteSettingsAdmin.configure" }))
      .toHaveAttribute("href", "/admin/settings/contact");
  });

  it("does not expose admin prompts to users without the existing permission", () => {
    mocks.useAuth.mockReturnValue({
      user: { permissions: ["product.read"] },
    });

    const { container } = render(<NotConfiguredWarning field="social" />);

    expect(container).toBeEmptyDOMElement();
  });
});
