import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchIdentityRecoveryConfig,
  requestIdentityRecovery,
  verifyIdentityRecovery,
} from "./identity-recovery.api";

describe("identity recovery API contract", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads the public recovery config and uses CSRF-protected requests", async () => {
    const calls: Array<{ url: string; options?: RequestInit }> = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      calls.push({ url, options });
      if (url === "/api/csrf-token") {
        return new Response(JSON.stringify({ token: "csrf-test-token" }), { status: 200 });
      }
      if (url === "/api/identity/recovery/config") {
        return new Response(JSON.stringify({
          enabled: true,
          otpTtlSeconds: 300,
          resendCooldownSeconds: 60,
          maxAttempts: 3,
        }), { status: 200 });
      }
      if (url.endsWith("/request")) {
        return new Response(JSON.stringify({
          challengeId: "challenge-1",
          expiresAt: "2026-12-09T12:05:00.000Z",
        }), { status: 202 });
      }
      return new Response(JSON.stringify({ recovered: true }), { status: 200 });
    });

    await expect(fetchIdentityRecoveryConfig()).resolves.toMatchObject({ enabled: true });
    await requestIdentityRecovery({
      currentPassword: "admin-password",
      destination: "542379572",
    });
    await verifyIdentityRecovery({ challengeId: "challenge-1", code: "123456" });

    const request = calls.find((call) => call.url.endsWith("/request"));
    const verify = calls.find((call) => call.url.endsWith("/verify"));
    expect(new Headers(request?.options?.headers).get("X-CSRF-Token")).toBe("csrf-test-token");
    expect(new Headers(verify?.options?.headers).get("X-CSRF-Token")).toBe("csrf-test-token");
    expect(JSON.parse(String(verify?.options?.body))).toEqual({
      challengeId: "challenge-1",
      code: "123456",
    });
  });
});
