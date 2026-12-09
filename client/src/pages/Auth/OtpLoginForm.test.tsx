import { I18nextProvider } from "react-i18next";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/lib/i18n";
import { ApiResponseError } from "@/api/http";
import { OtpLoginForm } from "./OtpLoginForm";

const otpApi = vi.hoisted(() => ({ requestTelegramOtp: vi.fn() }));

vi.mock("@/api/auth", () => ({
  requestTelegramOtp: otpApi.requestTelegramOtp,
}));

function renderForm(verifyOtp = vi.fn().mockResolvedValue(undefined)) {
  return {
    verifyOtp,
    ...render(
      <I18nextProvider i18n={i18n}>
        <OtpLoginForm
          verifyOtp={verifyOtp}
          isVerifying={false}
          onUsePassword={vi.fn()}
        />
      </I18nextProvider>,
    ),
  };
}

async function requestCode(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Telegram username or chat ID"), "@member");
  await user.click(screen.getByRole("button", { name: "Send code" }));
}

beforeEach(async () => {
  await i18n.changeLanguage("en");
  otpApi.requestTelegramOtp.mockReset();
  otpApi.requestTelegramOtp.mockResolvedValue({
    challengeId: "challenge-1",
    expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("OtpLoginForm", () => {
  it("requests a challenge and accepts a pasted numeric code before verifying", async () => {
    const user = userEvent.setup();
    const { verifyOtp } = renderForm();
    await requestCode(user);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "A sign-in code was sent to Telegram.",
    );
    const codeInput = screen.getByLabelText("6-digit verification code");
    expect(codeInput).toHaveFocus();
    fireEvent.change(codeInput, { target: { value: "12a-3456" } });
    expect(codeInput).toHaveValue("123456");

    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() => {
      expect(verifyOtp).toHaveBeenCalledWith({
        challengeId: "challenge-1",
        code: "123456",
        destination: "@member",
      });
    });
    expect(screen.queryByLabelText("6-digit verification code")).not.toBeInTheDocument();
  });

  it.each([
    [501, "LOGIN_FEATURE_DISABLED", "Telegram OTP sign-in is currently disabled."],
    [429, "OTP_RATE_LIMITED", "Too many attempts. Please wait and try again."],
  ] as const)("shows the mapped request error for status %s", async (status, code, message) => {
    const user = userEvent.setup();
    otpApi.requestTelegramOtp.mockRejectedValueOnce(
      new ApiResponseError(status, code, `${status}: request failed`),
    );
    renderForm();

    await user.type(screen.getByLabelText("Telegram username or chat ID"), "@member");
    await user.click(screen.getByRole("button", { name: "Send code" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("shows a generic retryable message for network failures", async () => {
    const user = userEvent.setup();
    otpApi.requestTelegramOtp.mockRejectedValueOnce(new TypeError("Network error"));
    renderForm();

    await user.type(screen.getByLabelText("Telegram username or chat ID"), "@member");
    await user.click(screen.getByRole("button", { name: "Send code" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not send the code. Check the Telegram username or chat ID and try again.",
    );
  });

  it("keeps the challenge visible when verification returns an invalid or expired code", async () => {
    const user = userEvent.setup();
    const verifyOtp = vi.fn().mockRejectedValue(
      new ApiResponseError(400, "OTP_INVALID", "400: invalid"),
    );
    renderForm(verifyOtp);
    await requestCode(user);
    await user.type(screen.getByLabelText("6-digit verification code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The code is invalid, expired, or already used. Request a new code.",
    );
    expect(screen.getByLabelText("6-digit verification code")).toHaveValue("123456");
  });

  it("asks new OTP users for a display name and retries with the actual backend contract", async () => {
    const user = userEvent.setup();
    const verifyOtp = vi.fn()
      .mockRejectedValueOnce(new ApiResponseError(400, "OTP_NAME_REQUIRED", "400: name required"))
      .mockResolvedValueOnce(undefined);
    renderForm(verifyOtp);
    await requestCode(user);
    await user.type(screen.getByLabelText("6-digit verification code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));

    const nameInput = await screen.findByLabelText("Your name");
    await user.type(nameInput, "New Member");
    await user.click(screen.getByRole("button", { name: "Verify and sign in" }));

    await waitFor(() => {
      expect(verifyOtp).toHaveBeenLastCalledWith({
        challengeId: "challenge-1",
        code: "123456",
        destination: "@member",
        name: "New Member",
      });
    });
    expect(screen.queryByLabelText("6-digit verification code")).not.toBeInTheDocument();
  });

  it("enforces the resend cooldown and disables verification at server expiry", async () => {
    vi.useFakeTimers();
    renderForm();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Telegram username or chat ID"), {
        target: { value: "@member" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Send code" }));
      await Promise.resolve();
    });

    const resend = screen.getByRole("button", { name: "Resend code in 60s" });
    expect(resend).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(screen.getByRole("button", { name: "Resend code" })).toBeEnabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60_000);
    });
    expect(screen.getByText("This code has expired. Request a new one.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify and sign in" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Resend code" })).toBeEnabled();
  });
});
