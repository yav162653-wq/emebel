import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { I18nextProvider } from "react-i18next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import { IdentityRecoverySection } from "./IdentityRecoverySection";

const recoveryApi = vi.hoisted(() => ({
  fetchConfig: vi.fn(),
  request: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({ user: { role: "admin" } }),
}));

vi.mock("../infrastructure/identity-recovery.api", () => ({
  fetchIdentityRecoveryConfig: recoveryApi.fetchConfig,
  requestIdentityRecovery: recoveryApi.request,
  verifyIdentityRecovery: recoveryApi.verify,
}));

function renderSection() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <IdentityRecoverySection />
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  recoveryApi.fetchConfig.mockResolvedValue({
    enabled: true,
    otpTtlSeconds: 300,
    resendCooldownSeconds: 60,
    maxAttempts: 3,
  });
  recoveryApi.request.mockResolvedValue({
    challengeId: "challenge-1",
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  });
  recoveryApi.verify.mockResolvedValue({ recovered: true });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("IdentityRecoverySection", () => {
  it("requests a challenge, verifies the code, and clears sensitive form state on success", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.type(await screen.findByLabelText("Telegram chat ID"), "542379572");
    await user.type(screen.getByLabelText("Current admin password"), "admin-password");
    await user.click(screen.getByRole("button", { name: "Send recovery code" }));

    await waitFor(() => {
      expect(recoveryApi.request).toHaveBeenCalledWith({
        currentPassword: "admin-password",
        destination: "542379572",
      });
    });

    const codeInput = screen.getByLabelText("6-digit Telegram code");
    await user.type(codeInput, "123456");
    await user.click(screen.getByRole("button", { name: "Verify and transfer" }));

    await waitFor(() => {
      expect(recoveryApi.verify).toHaveBeenCalledWith({
        challengeId: "challenge-1",
        code: "123456",
      });
      expect(screen.getByRole("status"))
        .toHaveTextContent("The Telegram identity was transferred to this admin account.");
    });
    expect(screen.queryByLabelText("6-digit Telegram code")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Telegram chat ID")).toHaveValue("");
    expect(screen.getByLabelText("Current admin password")).toHaveValue("");
  });
});
