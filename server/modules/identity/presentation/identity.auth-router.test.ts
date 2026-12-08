import assert from "node:assert/strict";
import test from "node:test";
import { apiErrorSchema } from "../../../../lib/api-zod/src";
import type { PublicUser } from "../../../../packages/contracts/src";
import { DomainError } from "../../../../packages/kernel/src";
import { UnauthorizedError } from "../../../utils/errors";
import type { IdentityRouterDependencies } from "./identity.router";
import { createIdentityRouter } from "./identity.router";
import { startHttpTestServer } from "../../../test-utils/http";

function publicUser(id: number): PublicUser {
  return {
    id,
    username: `member-${id}`,
    name: "Test Member",
    email: "member@example.test",
    emailVerified: false,
    role: "user",
    permissions: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    workspaces: [],
  };
}

function createDependencies(
  requestAccountLinkHandler: IdentityRouterDependencies["identityService"]["requestAccountLink"] =
    async () => {},
) {
  const calls: string[] = [];
  let sessionNumber = 0;
  const consumedRefreshTokens = new Set<string>();
  const identityService: IdentityRouterDependencies["identityService"] = {
    async login(username, password) {
      calls.push(`login:${username}:${password}`);
      if (password === "incorrect") {
        throw new DomainError("INVALID_CREDENTIALS", "Invalid credentials");
      }
      return publicUser(7);
    },
    async changePassword(_userId, currentPassword, newPassword) {
      calls.push(`change-password:${currentPassword}:${newPassword}`);
      if (currentPassword === "incorrect") {
        throw new DomainError("INVALID_CREDENTIALS", "Current password is incorrect");
      }
    },
    async register(input) {
      calls.push(`register:${input.username}`);
      return publicUser(8);
    },
    async getById(id) {
      return id === 7 || id === 8 ? publicUser(id) : null;
    },
    async updateProfile(id) {
      return publicUser(id);
    },
    async listIdentities() {
      return [];
    },
    async getIdentityIdForUser() {
      return 1;
    },
    async hasOtpIdentity() {
      return false;
    },
    async signInOtp() {
      return publicUser(7);
    },
    async unlinkIdentity() {
      return [];
    },
    async requestMagicLink(email) {
      calls.push(`magic:${email}`);
    },
    async consumeMagicLink() {
      return publicUser(7);
    },
    requestAccountLink: requestAccountLinkHandler,
    async consumeAccountLink() {
      return publicUser(7);
    },
  };
  const externalAuthService: IdentityRouterDependencies["externalAuthService"] = {
    availableProviders: () => [],
    async begin() {
      throw new Error("not used");
    },
    async complete() {
      return { user: publicUser(7), linked: false, providerId: "provider-user" };
    },
    async cancel() {
      return false;
    },
  };
  const identitySessionService: IdentityRouterDependencies["identitySessionService"] = {
    async create(input) {
      calls.push(`session-create:${input.userId}:${input.identityId}`);
      sessionNumber += 1;
      return {
        id: `auth-session-${input.userId}-${sessionNumber}`,
        refreshToken: `refresh-token-${sessionNumber}`,
      };
    },
    async rotateRefreshToken(refreshToken) {
      if (refreshToken !== "refresh-token-1" || consumedRefreshTokens.has(refreshToken)) {
        throw new DomainError("REFRESH_TOKEN_INVALID", "Refresh token is invalid or expired");
      }
      consumedRefreshTokens.add(refreshToken);
      return {
        id: "rotated-session",
        identityId: 1,
        userId: 7,
        deviceId: "device-1",
        expiresAt: new Date(Date.now() + 60_000),
        refreshToken: "rotated-token",
      };
    },
    async list() {
      return [];
    },
    async revokeSession(_userId, sessionId) {
      calls.push(`session-revoke:${sessionId}`);
    },
    async revokeIdentitySessions() {
      return 0;
    },
    async revokeAllSessions() {
      return 0;
    },
    async revokeCurrentSession(sessionId) {
      calls.push(`session-revoke:${sessionId}`);
    },
  };
  const otpService: IdentityRouterDependencies["otpService"] = {
    async request() {
      return { challengeId: "challenge", expiresAt: new Date("2026-01-01T00:05:00Z") };
    },
    async verify() {},
  };

  return {
    calls,
    router: createIdentityRouter(
      {
        externalAuthService,
        identitySessionService,
        identityAppOrigin: "https://shop.example",
        identityService,
        otpService,
      },
      (req, _res, next) => req.session.userId ? next() : next(new UnauthorizedError()),
    ),
  };
}

function sessionCookie(response: Response): string {
  const value = response.headers.get("set-cookie");
  assert.ok(value, "expected the auth response to establish a session");
  const match = /(?:^|,\s*)connect\.sid=([^;,]*)/.exec(value);
  assert.ok(match, "expected the express-session cookie");
  return `connect.sid=${match[1]}`;
}

function refreshCookie(response: Response): string {
  const value = response.headers.get("set-cookie");
  assert.ok(value, "expected an HttpOnly refresh-token cookie");
  const match = /(?:^|,\s*)identity\.refresh=([^;,]*)/.exec(value);
  assert.ok(match, "expected the refresh token to be set in a cookie");
  assert.match(value, /identity\.refresh=/);
  assert.match(value, /Path=\/api\/auth\/sessions\/refresh/i);
  assert.match(value, /HttpOnly/i);
  assert.match(value, /SameSite=Strict/i);
  return `identity.refresh=${match[1]}`;
}

test("register and login establish sessions, and logout invalidates them", async (t) => {
  const { calls, router } = createDependencies();
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/auth" });

  const registered = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: "new-member",
      password: "correct-horse-battery",
      name: "New Member",
      email: "new@example.test",
    }),
  });
  assert.equal(registered.status, 201);
  const registerCookie = sessionCookie(registered);
  const registerMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: registerCookie },
  });
  assert.equal(registerMe.status, 200);
  assert.equal((await registerMe.json()).id, 8);

  const loggedIn = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "member-7", password: "correct-password" }),
  });
  assert.equal(loggedIn.status, 200);
  const loginCookie = sessionCookie(loggedIn);
  const logout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { cookie: loginCookie },
  });
  assert.equal(logout.status, 200);
  assert.ok(calls.includes("session-revoke:auth-session-7-2"));

  const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { cookie: loginCookie },
  });
  assert.equal(afterLogout.status, 401);
});

test("auth routes return expected client errors for invalid credentials and malformed bodies", async (t) => {
  const { router } = createDependencies();
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/auth" });

  const badCredentials = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "member-7", password: "incorrect" }),
  });
  assert.equal(badCredentials.status, 401);
  assert.equal((await badCredentials.json()).code, "INVALID_CREDENTIALS");

  const invalidRegister = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "x", password: "short", name: "" }),
  });
  assert.equal(invalidRegister.status, 400);
  const validationError = apiErrorSchema.parse(await invalidRegister.json());
  assert.equal(validationError.code, "VALIDATION_ERROR");
  assert.ok(validationError.errors?.some((error) => error.field === "username"));

  const invalidLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "", password: "" }),
  });
  assert.equal(invalidLogin.status, 400);
});

test("password changes require authentication and rotate the current session", async (t) => {
  const { calls, router } = createDependencies();
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/auth" });
  const unauthorized = await fetch(`${baseUrl}/api/auth/password`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ currentPassword: "old-password", newPassword: "new-password" }),
  });
  assert.equal(unauthorized.status, 401);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "member-7", password: "correct-password" }),
  });
  const cookie = sessionCookie(login);
  const changed = await fetch(`${baseUrl}/api/auth/password`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ currentPassword: "correct-password", newPassword: "new-password" }),
  });
  assert.equal(changed.status, 200);
  assert.deepEqual(await changed.json(), { ok: true });
  assert.deepEqual(calls, [
    "login:member-7:correct-password",
    "session-create:7:1",
    "change-password:correct-password:new-password",
    "session-create:7:1",
    "session-revoke:auth-session-7-1",
  ]);

  const newCookie = sessionCookie(changed);
  const me = await fetch(`${baseUrl}/api/auth/me`, { headers: { cookie: newCookie } });
  assert.equal(me.status, 200);

  const incorrect = await fetch(`${baseUrl}/api/auth/password`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: newCookie },
    body: JSON.stringify({ currentPassword: "incorrect", newPassword: "new-password" }),
  });
  assert.equal(incorrect.status, 401);
});

test("refresh tokens rotate once and replay is rejected", async (t) => {
  const { router } = createDependencies();
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/auth" });
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "member-7", password: "correct-password" }),
  });
  assert.equal(login.status, 200);
  const oldSessionCookie = sessionCookie(login);
  const oldRefreshCookie = refreshCookie(login);

  const refreshed = await fetch(`${baseUrl}/api/auth/sessions/refresh`, {
    method: "POST",
    headers: { cookie: `${oldSessionCookie}; ${oldRefreshCookie}` },
  });
  assert.equal(refreshed.status, 200);
  const newSessionCookie = sessionCookie(refreshed);
  const newRefreshCookie = refreshCookie(refreshed);
  assert.notEqual(newSessionCookie, oldSessionCookie);
  assert.notEqual(newRefreshCookie, oldRefreshCookie);

  const replay = await fetch(`${baseUrl}/api/auth/sessions/refresh`, {
    method: "POST",
    headers: { cookie: `${oldSessionCookie}; ${oldRefreshCookie}` },
  });
  assert.equal(replay.status, 401);
  assert.equal((await replay.json()).code, "REFRESH_TOKEN_INVALID");
});

test("magic-link routes validate input and keep the request response generic", async (t) => {
  const { calls, router } = createDependencies();
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/auth" });

  const request = await fetch(`${baseUrl}/api/auth/magic-link/request`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "member@example.test" }),
  });
  assert.equal(request.status, 202);
  assert.match((await request.json()).message, /If the address is eligible/);
  assert.deepEqual(calls, ["magic:member@example.test"]);

  const invalid = await fetch(`${baseUrl}/api/auth/magic-link/request`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "not-an-email" }),
  });
  assert.equal(invalid.status, 400);

  const consumed = await fetch(`${baseUrl}/api/auth/magic-link/consume`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: "0123456789abcdef0123456789abcdef" }),
  });
  assert.equal(consumed.status, 200);
  assert.equal((await consumed.json()).id, 7);
  assert.ok(sessionCookie(consumed));
});

test("account email configuration failures return a safe service unavailable response", async (t) => {
  const { router } = createDependencies(async () => {
    throw new DomainError(
      "EMAIL_SENDER_NOT_CONFIGURED",
      "Email delivery is not configured. Configure AUTH_EMAIL_FROM and RESEND_API_KEY.",
    );
  });
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/auth" });
  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "member-7", password: "correct-password" }),
  });
  const cookie = sessionCookie(login);

  const response = await fetch(`${baseUrl}/api/auth/account-link/request`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ email: "new@example.test" }),
  });

  assert.equal(response.status, 503);
  const error = apiErrorSchema.parse(await response.json());
  assert.equal(error.code, "EMAIL_SENDER_NOT_CONFIGURED");
  assert.match(error.error, /AUTH_EMAIL_FROM/);
  assert.match(error.error, /RESEND_API_KEY/);
  assert.equal(JSON.stringify(error).includes("re_test_secret_value"), false);
});
