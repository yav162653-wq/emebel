import { afterEach, describe, expect, it, vi } from "vitest";
import { requestTelegramOtp, verifyTelegramOtp } from "./auth";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Telegram OTP API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests a Telegram sign-in challenge through the CSRF-protected API client", async () => {
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ token: "csrf-token" }))
      .mockResolvedValueOnce(jsonResponse({
        challengeId: "challenge-1",
        expiresAt: "2026-07-14T12:05:00.000Z",
      }, 202));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestTelegramOtp("@member")).resolves.toEqual({
      challengeId: "challenge-1",
      expiresAt: "2026-07-14T12:05:00.000Z",
    });

    const request = fetchMock.mock.calls[1];
    expect(request?.[0]).toBe("/api/auth/otp/request");
    expect(new Headers(request?.[1]?.headers).get("X-CSRF-Token")).toBe("csrf-token");
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      channel: "telegram_otp",
      destination: "@member",
      purpose: "sign_in",
    });
  });

  it("verifies the challenge using the backend's destination contract", async () => {
    const user = {
      id: 1,
      username: null,
      name: "Member",
      email: null,
      emailVerified: false,
      role: "user",
      permissions: [],
      createdAt: "2026-07-14T12:00:00.000Z",
      workspaces: [],
    };
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ token: "csrf-token" }))
      .mockResolvedValueOnce(jsonResponse(user));
    vi.stubGlobal("fetch", fetchMock);

    await expect(verifyTelegramOtp({
      challengeId: "challenge-1",
      code: "123456",
      destination: "@member",
    })).resolves.toEqual(user);

    const request = fetchMock.mock.calls[1];
    expect(request?.[0]).toBe("/api/auth/otp/verify");
    expect(new Headers(request?.[1]?.headers).get("X-CSRF-Token")).toBe("csrf-token");
    expect(JSON.parse(String(request?.[1]?.body))).toEqual({
      challengeId: "challenge-1",
      code: "123456",
      destination: "@member",
    });
  });
});
