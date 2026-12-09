import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicIdentity } from "@shared/routes";
import { ApiResponseError } from "@/api/http";
import i18n from "@/lib/i18n";
import { LinkedAccountsSection } from "./LinkedAccountsSection";

const identityApi = vi.hoisted(() => ({
  fetchLinkedIdentities: vi.fn(),
  requestTelegramIdentityLink: vi.fn(),
  verifyTelegramIdentityLink: vi.fn(),
  unlinkIdentity: vi.fn(),
}));

vi.mock("../infrastructure/identity.api", () => identityApi);
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

const localIdentity: PublicIdentity = {
  id: 1,
  provider: "local",
  providerId: "admin",
  createdAt: "2026-01-01T00:00:00.000Z",
  verifiedAt: null,
  lastUsedAt: null,
};

const telegramIdentity: PublicIdentity = {
  id: 2,
  provider: "telegram_otp",
  providerId: "123456789",
  createdAt: "2026-12-09T07:00:00.000Z",
  verifiedAt: "2026-12-09T07:00:00.000Z",
  lastUsedAt: "2026-12-09T07:00:00.000Z",
};

function renderSection() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <LinkedAccountsSection />
      </QueryClientProvider>
    </I18nextProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  identityApi.fetchLinkedIdentities.mockReset().mockResolvedValue([localIdentity]);
  identityApi.requestTelegramIdentityLink.mockReset().mockResolvedValue({
    challengeId: "link-challenge",
    linkToken: "x".repeat(32),
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  });
  identityApi.verifyTelegramIdentityLink.mockReset().mockResolvedValue({
    identities: [localIdentity, telegramIdentity],
  });
  identityApi.unlinkIdentity.mockReset().mockResolvedValue([telegramIdentity]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("LinkedAccountsSection", () => {
  it("requests and verifies a Telegram link while keeping the code in the form state", async () => {
    const user = userEvent.setup();
    identityApi.fetchLinkedIdentities
      .mockResolvedValueOnce([localIdentity])
      .mockResolvedValue([localIdentity, telegramIdentity]);
    renderSection();

    await user.click(await screen.findByRole("button", { name: "Link Telegram" }));
    await user.type(screen.getByLabelText("Telegram chat ID"), "123456789");
    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "A verification code was sent to Telegram.",
    );
    expect(identityApi.requestTelegramIdentityLink.mock.calls[0]?.[0]).toBe("123456789");
    const codeInput = screen.getByLabelText("6-digit verification code");
    expect(codeInput).toHaveFocus();
    fireEvent.change(codeInput, { target: { value: "12a-3456" } });
    expect(codeInput).toHaveValue("123456");

    await user.click(screen.getByRole("button", { name: "Verify and link" }));
    await waitFor(() => {
      expect(identityApi.verifyTelegramIdentityLink.mock.calls[0]?.[0]).toEqual({
        challengeId: "link-challenge",
        linkToken: "x".repeat(32),
        code: "123456",
        destination: "123456789",
      });
    });
    expect(await screen.findByText("••••6789")).toBeInTheDocument();
  });

  it.each([
    [501, "OTP_PROVIDER_NOT_IMPLEMENTED", "Telegram identity linking is currently disabled."],
    [409, "IDENTITY_ALREADY_LINKED", "This Telegram identity is already linked to another account."],
    [429, "IDENTITY_LINK_REQUEST_RATE_LIMITED", "Too many linking attempts. Please wait and try again."],
  ] as const)("maps request status %s to a safe message", async (status, code, message) => {
    const user = userEvent.setup();
    identityApi.requestTelegramIdentityLink.mockRejectedValueOnce(
      new ApiResponseError(status, code, `${status}: hidden backend detail`),
    );
    renderSection();

    await user.click(await screen.findByRole("button", { name: "Link Telegram" }));
    await user.type(screen.getByLabelText("Telegram chat ID"), "123456789");
    await user.click(screen.getByRole("button", { name: "Send verification code" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("hidden backend detail")).not.toBeInTheDocument();
  });

  it("shows verify errors and retains the challenge for a retry", async () => {
    const user = userEvent.setup();
    identityApi.verifyTelegramIdentityLink.mockRejectedValueOnce(
      new ApiResponseError(400, "OTP_INVALID", "400: invalid"),
    );
    renderSection();

    await user.click(await screen.findByRole("button", { name: "Link Telegram" }));
    await user.type(screen.getByLabelText("Telegram chat ID"), "123456789");
    await user.click(screen.getByRole("button", { name: "Send verification code" }));
    const codeInput = await screen.findByLabelText("6-digit verification code");
    await user.type(codeInput, "123456");
    await user.click(screen.getByRole("button", { name: "Verify and link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The code or link request is invalid or expired.",
    );
    expect(screen.getByLabelText("6-digit verification code")).toBeInTheDocument();
  });

  it("shows and enforces the cooldown and expiry countdown", async () => {
    renderSection();

    await screen.findByRole("button", { name: "Link Telegram" });
    vi.useFakeTimers();
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Link Telegram" }));
    });
    act(() => {
      fireEvent.change(screen.getByLabelText("Telegram chat ID"), {
        target: { value: "123456789" },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send verification code" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    const codeInput = screen.getByLabelText("6-digit verification code");
    fireEvent.change(codeInput, { target: { value: "123456" } });
    expect(screen.getByRole("button", { name: "Resend in 01:00" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Verify and link" })).toBeEnabled();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByRole("button", { name: "Resend code" })).toBeEnabled();

    await act(async () => {
      vi.advanceTimersByTime(4 * 60_000);
    });
    expect(screen.getByText("This code has expired. Request a new code.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify and link" })).toBeDisabled();
  });

  it("prevents unlinking the account's last sign-in method", async () => {
    renderSection();

    const unlink = await screen.findByRole("button", { name: "Unlink Password" });
    expect(unlink).toBeDisabled();
    expect(screen.getByText("Keep at least one sign-in method linked.")).toBeInTheDocument();
  });
});
