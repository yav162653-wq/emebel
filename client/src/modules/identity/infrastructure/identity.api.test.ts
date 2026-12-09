import { afterEach, describe, expect, it, vi } from "vitest";
import {
  requestTelegramIdentityLink,
  unlinkIdentity,
  verifyTelegramIdentityLink,
} from "./identity.api";

describe("identity API contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests a Telegram link through the CSRF-aware client", async () => {
    const calls: Array<{ url: string; options?: RequestInit }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, options });
      if (url === "/api/csrf-token") {
        return new Response(JSON.stringify({ token: "csrf-test-token" }), { status: 200 });
      }
      return new Response(JSON.stringify({
        challengeId: "challenge-1",
        linkToken: "x".repeat(32),
        expiresAt: "2026-12-09T12:05:00.000Z",
      }), { status: 202 });
    });

    await requestTelegramIdentityLink("123456789");

    const request = calls.find((call) => call.url === "/api/identity/link/request");
    expect(request?.options?.method).toBe("POST");
    expect(JSON.parse(String(request?.options?.body))).toEqual({
      channel: "telegram_otp",
      destination: "123456789",
    });
    expect(new Headers(request?.options?.headers).get("X-CSRF-Token")).toBe("csrf-test-token");
    expect(request?.options?.credentials).toBe("include");
  });

  it("verifies with the server-issued one-time token and validates the response", async () => {
    const calls: Array<{ url: string; options?: RequestInit }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, options });
      if (url === "/api/csrf-token") {
        return new Response(JSON.stringify({ token: "csrf-test-token" }), { status: 200 });
      }
      return new Response(JSON.stringify({ identities: [] }), { status: 201 });
    });

    const response = await verifyTelegramIdentityLink({
      linkToken: "x".repeat(32),
      challengeId: "challenge-1",
      code: "123456",
      destination: "123456789",
    });

    expect(response.identities).toEqual([]);
    const request = calls.find((call) => call.url === "/api/identity/link/confirm");
    expect(JSON.parse(String(request?.options?.body))).toEqual({
      linkToken: "x".repeat(32),
      challengeId: "challenge-1",
      code: "123456",
      destination: "123456789",
    });
    expect(new Headers(request?.options?.headers).get("X-CSRF-Token")).toBe("csrf-test-token");
  });

  it("unlinks through the CSRF-aware client", async () => {
    const calls: Array<{ url: string; options?: RequestInit }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, options });
      if (url === "/api/csrf-token") {
        return new Response(JSON.stringify({ token: "csrf-test-token" }), { status: 200 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });

    await unlinkIdentity(42);

    const request = calls.find((call) => call.url === "/api/auth/identities/42");
    expect(request?.options?.method).toBe("DELETE");
    expect(new Headers(request?.options?.headers).get("X-CSRF-Token")).toBe("csrf-test-token");
  });
});
