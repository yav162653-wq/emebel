import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteSettingsAdminResponse } from "@shared/routes";
import { AdminSiteSettingsTab } from "./AdminSiteSettingsTab";

const mocks = vi.hoisted(() => ({
  useAdminSiteSettings: vi.fn(),
  useSaveAdminSiteSettings: vi.fn(),
  mutate: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: mocks.toast }),
}));

vi.mock("../application/use-admin-site-settings", () => ({
  useAdminSiteSettings: mocks.useAdminSiteSettings,
  useSaveAdminSiteSettings: mocks.useSaveAdminSiteSettings,
}));

vi.mock("@/modules/site-content/ui/SitePagesEditor", () => ({
  SitePagesEditor: () => <div data-testid="site-pages-editor" />,
}));

const savedSettings: SiteSettingsAdminResponse = {
  baseLocale: "uz",
  settings: {
    brand: { name: "Sample Store", logoUrl: null },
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
  },
};

describe("AdminSiteSettingsTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useAdminSiteSettings.mockReturnValue({
      data: savedSettings,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    mocks.useSaveAdminSiteSettings.mockReturnValue({
      mutate: mocks.mutate,
      isPending: false,
      isError: false,
    });
  });

  it("previews draft changes and cancel restores the saved value", () => {
    render(<AdminSiteSettingsTab section="brand" />);

    const name = screen.getByLabelText("siteSettingsAdmin.fields.brandName");
    fireEvent.change(name, { target: { value: "Draft Brand" } });

    expect(screen.getByTestId("site-settings-preview")).toHaveTextContent("Draft Brand");
    expect(screen.getByRole("button", { name: "common.save" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "common.cancel" }));

    expect(name).toHaveValue("Sample Store");
    expect(screen.getByTestId("site-settings-preview")).toHaveTextContent("Sample Store");
    expect(screen.getByRole("button", { name: "common.save" })).toBeDisabled();
  });

  it("saves cleared optional brand values as null", () => {
    render(<AdminSiteSettingsTab section="brand" />);

    fireEvent.change(screen.getByLabelText("siteSettingsAdmin.fields.brandName"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ brand: { name: null, logoUrl: null } }),
      expect.any(Object),
    );
    expect(screen.getByTestId("site-settings-preview")).toHaveTextContent(
      "siteSettingsAdmin.brandFallback",
    );
  });

  it("shows inline schema validation and does not submit an invalid logo URL", () => {
    render(<AdminSiteSettingsTab section="brand" />);

    fireEvent.change(screen.getByLabelText("siteSettingsAdmin.fields.logoUrl"), {
      target: { value: "http://insecure.example/logo.png" },
    });
    fireEvent.click(screen.getByRole("button", { name: "common.save" }));

    expect(screen.getByText("siteSettingsAdmin.validationSummary")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("routes the pages section to the existing localized page editor", () => {
    render(<AdminSiteSettingsTab section="pages" />);

    expect(screen.getByTestId("site-pages-editor")).toBeInTheDocument();
    expect(screen.queryByTestId("site-settings-form")).not.toBeInTheDocument();
  });
});
