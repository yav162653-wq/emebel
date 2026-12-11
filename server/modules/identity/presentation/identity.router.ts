import { createHash, randomUUID } from "node:crypto";
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { DomainError } from "../../../../packages/kernel/src";
import type { IdentityProvider } from "../../../../packages/contracts/src";
import {
  emailSchema,
  identityLinkConfirmSchema,
  identityLinkRequestSchema,
  identityProviderSchema,
  identityIdParamSchema,
  loginSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordChangeSchema,
  profileSchema,
  registerSchema,
  tokenSchema,
} from "../../../../lib/api-zod/src";
import { AppError, UnauthorizedError } from "../../../utils/errors";
import { asyncHandler } from "../../../utils/asyncHandler";
import {
  authLimiter,
  identityLinkRequestLimiter,
  identityLinkVerifyLimiter,
  loginLimiter,
  otpRequestLimiter,
  otpVerifyLimiter,
  passwordResetLimiter,
} from "../../../middleware/rateLimiter";
import { getAuthenticatedUserId, requireAuth } from "../../../middleware/auth";
import { logger } from "../../../config/logger";
import { createResponseSpanMiddleware } from "../../../config/tracing";
import { SESSION_ABSOLUTE_TIMEOUT_MS } from "../../../config/session-policy";
import { env } from "../../../config/env";
import type { ExternalAuthService } from "../application/external-auth.service";
import type { IdentitySessionService } from "../application/identity-session.service";
import type { IdentityService } from "../application/identity.service";
import type { OtpService } from "../application/otp.service";
import { normalizeOtpDestination } from "../domain/otp";

function mapIdentityError(error: unknown): unknown {
  if (
    typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "P2002"
  ) {
    return new AppError("Identity already exists", 409, "IDENTITY_CONFLICT");
  }
  if (!(error instanceof DomainError)) return error;

  const statusByCode: Record<string, number> = {
    INVALID_CREDENTIALS: 401,
    REFRESH_TOKEN_INVALID: 401,
    PASSWORD_SIGN_IN_NOT_CONFIGURED: 400,
    LOGIN_FEATURE_DISABLED: 501,
    OTP_PROVIDER_NOT_CONFIGURED: 503,
    INVALID_AUTH_TOKEN: 400,
    ACCOUNT_NOT_FOUND: 404,
    USERNAME_TAKEN: 409,
    EMAIL_IN_USE: 409,
    ACCOUNT_LINK_REQUIRES_SIGN_IN: 409,
    ACCOUNT_LINK_ADMIN_REQUIRED: 403,
    IDENTITY_ALREADY_LINKED: 409,
    OTP_RATE_LIMITED: 429,
    OTP_PROVIDER_UNAVAILABLE: 503,
    OTP_PROVIDER_NOT_IMPLEMENTED: 501,
    OTP_INVALID: 400,
    OTP_NAME_REQUIRED: 400,
    OTP_LINK_FLOW_REQUIRED: 400,
    EMAIL_DELIVERY_NOT_CONFIGURED: 503,
    EMAIL_SENDER_NOT_CONFIGURED: 503,
    EMAIL_DELIVERY_FAILED: 503,
    AUTH_EMAIL_NOT_VERIFIED: 403,
    UNSUPPORTED_IDENTITY_PROVIDER: 400,
    EXTERNAL_AUTH_NOT_CONFIGURED: 503,
    EXTERNAL_AUTH_PROVIDER_UNAVAILABLE: 503,
    EXTERNAL_AUTH_PROVIDER_FAILED: 401,
    INVALID_EXTERNAL_AUTH_STATE: 400,
    EXTERNAL_AUTH_SESSION_CHANGED: 401,
    INVALID_EMAIL: 400,
    INVALID_USERNAME: 400,
  };
  return new AppError(error.message, statusByCode[error.code] ?? 400, error.code);
}

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

export interface IdentityRouterDependencies {
  features?: {
    otpLogin: boolean;
    googleLogin: boolean;
    telegramLogin: boolean;
  };
  externalAuthService: Pick<
    ExternalAuthService,
    "availableProviders" | "begin" | "complete" | "cancel"
  >;
  identityAppOrigin: string;
  identityService: Pick<
    IdentityService,
    | "login"
    | "changePassword"
    | "register"
    | "getById"
    | "updateProfile"
    | "listIdentities"
    | "validateOtpIdentityLink"
    | "requestOtpIdentityLink"
    | "getPendingOtpIdentityLink"
    | "confirmOtpIdentityLink"
    | "recordOtpIdentityLinkFailure"
    | "getIdentityIdForUser"
    | "hasOtpIdentity"
    | "signInOtp"
    | "unlinkIdentity"
    | "requestMagicLink"
    | "consumeMagicLink"
    | "requestAccountLink"
    | "consumeAccountLink"
  >;
  identitySessionService: Pick<
    IdentitySessionService,
    | "create"
    | "list"
    | "revokeSession"
    | "revokeIdentitySessions"
    | "revokeAllSessions"
    | "revokeCurrentSession"
    | "rotateRefreshToken"
  >;
  otpService: Pick<OtpService, "request" | "verify">;
}

function route(handler: Handler) {
  return asyncHandler(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(mapIdentityError(error));
    }
  });
}

function identityLinkErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = error.code;
    if (typeof code === "string" && /^[A-Z0-9_]{3,100}$/.test(code)) return code;
  }
  return "IDENTITY_LINK_FAILED";
}

async function auditIdentityLinkFailure(
  identityService: IdentityRouterDependencies["identityService"],
  userId: number,
  input: {
    provider?: "telegram_otp" | "sms_otp";
    stage: "request" | "verify";
    ip?: string | null;
  },
  error: unknown,
): Promise<void> {
  try {
    await identityService.recordOtpIdentityLinkFailure(userId, {
      ...input,
      errorCode: identityLinkErrorCode(error),
    });
  } catch (auditError) {
    throw new AggregateError(
      [error, auditError],
      "Identity link failed and the failure could not be audited",
    );
  }
}

function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((error) => (error ? reject(error) : resolve()));
  });
}

const refreshCookieName = "identity.refresh";
const refreshCookiePath = "/api/auth/sessions/refresh";

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: refreshCookiePath,
  };
}

function readRefreshCookie(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const cookie of cookieHeader.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== refreshCookieName) continue;
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim()) || null;
    } catch {
      return null;
    }
  }
  return null;
}

function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(refreshCookieName, token, {
    ...refreshCookieOptions(),
    expires: expiresAt,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(refreshCookieName, refreshCookieOptions());
}

async function establishSession(
  req: Request,
  res: Response,
  userId: number,
  provider: IdentityProvider,
  providerId: string | undefined,
  identityService: IdentityRouterDependencies["identityService"],
  identitySessionService: IdentityRouterDependencies["identitySessionService"],
): Promise<void> {
  const previousAuthSessionId = req.session.authSessionId;
  const identityId = await identityService.getIdentityIdForUser(userId, provider, providerId);
  await new Promise<void>((resolve, reject) => {
    req.session.regenerate((error) => (error ? reject(error) : resolve()));
  });
  const deviceId = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_ABSOLUTE_TIMEOUT_MS);
  const authSession = await identitySessionService.create({
    userId,
    identityId,
    expressSessionId: req.sessionID,
    deviceId,
    ip: req.ip || null,
    userAgent: req.get("user-agent") ?? null,
    expiresAt,
  });
  req.session.userId = userId;
  req.session.identityId = identityId;
  req.session.authSessionId = authSession.id;
  req.session.deviceId = deviceId;
  req.session.authenticatedAt = Date.now();
  try {
    await saveSession(req);
  } catch (saveError) {
    try {
      await identitySessionService.revokeCurrentSession(authSession.id);
    } catch (revokeError) {
      throw new AggregateError(
        [saveError, revokeError],
        "Express session persistence failed and its identity session could not be revoked",
      );
    }
    throw saveError;
  }
  if (previousAuthSessionId && previousAuthSessionId !== authSession.id) {
    await identitySessionService.revokeCurrentSession(previousAuthSessionId);
  }
  setRefreshCookie(res, authSession.refreshToken, expiresAt);
}

async function destroySession(req: Request): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    req.session.destroy((error) => (error ? reject(error) : resolve()));
  });
}

function routeParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : value?.[0] ?? "";
}

function authOperation(req: Request): string {
  const staticOperations: Record<string, string> = {
    "GET /external/providers": "external.providers",
    "POST /login": "login",
    "POST /register": "register",
    "POST /logout": "logout",
    "GET /me": "session.read",
    "PATCH /profile": "profile.update",
    "GET /identities": "identities.read",
    "POST /magic-link/request": "magic_link.request",
    "POST /magic-link/consume": "magic_link.consume",
    "POST /account-link/request": "account_link.request",
    "POST /account-link/consume": "account_link.consume",
    "POST /identity/link/request": "identity_link.request",
    "POST /identity/link/confirm": "identity_link.confirm",
    "POST /otp/request": "otp.request",
    "POST /otp/verify": "otp.verify",
    "POST /sessions/refresh": "session.refresh",
  };
  const operation = staticOperations[`${req.method} ${req.path}`];
  if (operation) return operation;
  if (req.method === "GET" && /^\/external\/[^/]+\/callback$/.test(req.path)) {
    return "external.callback";
  }
  if (req.method === "GET" && /^\/external\/[^/]+\/link$/.test(req.path)) {
    return "external.link";
  }
  if (req.method === "GET" && /^\/external\/[^/]+$/.test(req.path)) {
    return "external.begin";
  }
  return "other";
}

export function createIdentityRouter(
  dependencies: IdentityRouterDependencies,
  authenticate: RequestHandler = requireAuth,
): Router {
  const router = Router();
  const {
    externalAuthService,
    features = {
      otpLogin: env.FEATURE_OTP_LOGIN,
      googleLogin: env.FEATURE_GOOGLE_LOGIN,
      telegramLogin: env.FEATURE_TELEGRAM_LOGIN,
    },
    identityAppOrigin,
    identityService,
    identitySessionService,
    otpService,
  } = dependencies;

  const isExternalLoginEnabled = (provider: string) => {
    if (provider === "google") return features.googleLogin;
    if (provider === "telegram") return features.telegramLogin;
    return true;
  };

  const requireExternalLoginEnabled = (provider: string) => {
    if (!isExternalLoginEnabled(provider)) {
      throw new DomainError("LOGIN_FEATURE_DISABLED", "This sign-in provider is disabled");
    }
  };

  const requireOtpLoginEnabled = () => {
    if (!features.otpLogin) {
      throw new DomainError("LOGIN_FEATURE_DISABLED", "OTP login is disabled");
    }
  };

  router.use(createResponseSpanMiddleware((req) => {
    const operation = authOperation(req);
    return {
      name: `auth.${operation}`,
      attributes: { "auth.operation": operation },
    };
  }));

router.get(
  "/external/providers",
  route(async (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      providers: externalAuthService.availableProviders().filter(isExternalLoginEnabled),
    });
  }),
);

router.get(
  "/external/:provider",
  authLimiter,
  route(async (req, res) => {
    const provider = routeParam(req.params.provider);
    requireExternalLoginEnabled(provider);
    const authorizationUrl = await externalAuthService.begin(provider);
    rememberExternalAuthState(req, provider, authorizationUrl);
    await saveSession(req);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.redirect(302, authorizationUrl);
  }),
);

router.get(
  "/external/:provider/link",
  authenticate,
  authLimiter,
  route(async (req, res) => {
    const provider = routeParam(req.params.provider);
    const authorizationUrl = await externalAuthService.begin(
      provider,
      getAuthenticatedUserId(req),
    );
    rememberExternalAuthState(req, provider, authorizationUrl);
    await saveSession(req);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.redirect(302, authorizationUrl);
  }),
);

function queryString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function externalAuthStateHash(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

function rememberExternalAuthState(
  req: Request,
  provider: string,
  authorizationUrl: string,
): void {
  const state = queryString(new URL(authorizationUrl).searchParams.get("state"));
  if (!state) {
    throw new DomainError("INVALID_EXTERNAL_AUTH_STATE", "Invalid external sign-in response");
  }

  const stateHash = externalAuthStateHash(state);
  const pendingStates = req.session.externalAuthStates ?? [];
  req.session.externalAuthStates = [
    ...pendingStates.filter((entry) => entry.stateHash !== stateHash),
    { provider, stateHash },
  ].slice(-5);
}

function consumeExternalAuthState(req: Request, provider: string, state: string): boolean {
  const stateHash = externalAuthStateHash(state);
  const pendingStates = req.session.externalAuthStates ?? [];
  const isBoundToSession = pendingStates.some(
    (entry) => entry.provider === provider && entry.stateHash === stateHash,
  );
  if (!isBoundToSession) return false;

  req.session.externalAuthStates = pendingStates.filter(
    (entry) => entry.provider !== provider || entry.stateHash !== stateHash,
  );
  return true;
}

function safeAuthRedirect(path: "/login" | "/shop" | "/account", error?: string): string {
  const url = new URL(path, identityAppOrigin);
  if (error) url.searchParams.set("auth_error", error);
  return url.toString();
}

router.get(
  "/external/:provider/callback",
  authLimiter,
  asyncHandler(async (req, res) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("Referrer-Policy", "no-referrer");

    const provider = routeParam(req.params.provider);
    const state = queryString(req.query.state);
    const isAuthenticated = Boolean(req.session.userId);

    try {
      if (!isAuthenticated) requireExternalLoginEnabled(provider);
      if (!state || !consumeExternalAuthState(req, provider, state)) {
        throw new DomainError("INVALID_EXTERNAL_AUTH_STATE", "Invalid external sign-in response");
      }

      if (queryString(req.query.error)) {
        const linked = await externalAuthService.cancel(provider, state);
        res.redirect(302, safeAuthRedirect(linked ? "/account" : "/login", "cancelled"));
        return;
      }

      const code = queryString(req.query.code);
      if (!code || !state) {
        throw new DomainError("INVALID_EXTERNAL_AUTH_STATE", "Invalid external sign-in response");
      }

      const result = await externalAuthService.complete(provider, {
        code,
        state,
        currentUserId: req.session.userId,
        ip: req.ip || null,
      });
      await establishSession(
        req,
        res,
        result.user.id,
        identityProviderSchema.parse(provider),
        result.providerId,
        identityService,
        identitySessionService,
      );
      res.redirect(302, safeAuthRedirect(result.linked ? "/account" : "/shop"));
    } catch (error) {
      const errorCode = error instanceof DomainError ? error.code : "EXTERNAL_AUTH_FAILED";
      logger.warn({ provider, errorCode }, "External identity sign-in failed");
      const redirectPath = isAuthenticated ? "/account" : "/login";
      const redirectCode =
        errorCode === "ACCOUNT_LINK_REQUIRES_SIGN_IN"
          ? "link_required"
          : errorCode === "EMAIL_IN_USE"
            ? "email_in_use"
          : errorCode === "IDENTITY_ALREADY_LINKED"
            ? "identity_in_use"
            : "provider_failed";
      res.redirect(302, safeAuthRedirect(redirectPath, redirectCode));
    }
  }),
);

router.post(
  "/login",
  loginLimiter,
  route(async (req, res) => {
    const input = loginSchema.parse(req.body);
    const user = await identityService.login(input.username, input.password);
    await establishSession(req, res, user.id, "local", undefined, identityService, identitySessionService);
    res.json(user);
  }),
);

router.post(
  "/register",
  authLimiter,
  route(async (req, res) => {
    const input = registerSchema.parse(req.body);
    const user = await identityService.register(input);
    await establishSession(req, res, user.id, "local", undefined, identityService, identitySessionService);
    res.status(201).json(user);
  }),
);

router.post(
  "/logout",
  route(async (req, res) => {
    if (req.session.authSessionId) {
      await identitySessionService.revokeCurrentSession(req.session.authSessionId);
    }
    await destroySession(req);
    res.clearCookie("connect.sid");
    clearRefreshCookie(res);
    res.sendStatus(200);
  }),
);

router.get(
  "/me",
  authenticate,
  route(async (req, res) => {
    const user = await identityService.getById(getAuthenticatedUserId(req));
    if (!user) {
      req.session.destroy(() => {});
      throw new UnauthorizedError("Session expired");
    }
    res.json(user);
  }),
);

router.patch(
  "/profile",
  authenticate,
  route(async (req, res) => {
    const input = profileSchema.parse(req.body);
    const user = await identityService.updateProfile(getAuthenticatedUserId(req), input);
    res.json(user);
  }),
);

router.post(
  "/password",
  authenticate,
  passwordResetLimiter,
  route(async (req, res) => {
    const input = passwordChangeSchema.parse(req.body);
    const userId = getAuthenticatedUserId(req);
    await identityService.changePassword(userId, input.currentPassword, input.newPassword);
    await establishSession(req, res, userId, "local", undefined, identityService, identitySessionService);
    res.json({ ok: true });
  }),
);

router.get(
  "/identities",
  authenticate,
  route(async (req, res) => {
    res.json(await identityService.listIdentities(getAuthenticatedUserId(req)));
  }),
);

router.delete(
  "/identities/:identityId",
  authenticate,
  route(async (req, res) => {
    const { identityId } = identityIdParamSchema.parse(req.params);
    const userId = getAuthenticatedUserId(req);
    const identities = await identityService.unlinkIdentity(userId, identityId, req.ip || null);
    if (req.session.identityId === identityId) {
      await destroySession(req);
      res.clearCookie("connect.sid");
      clearRefreshCookie(res);
    }
    res.json(identities);
  }),
);

router.get(
  "/sessions",
  authenticate,
  route(async (req, res) => {
    res.json(await identitySessionService.list(getAuthenticatedUserId(req)));
  }),
);

router.post(
  "/sessions/refresh",
  authLimiter,
  route(async (req, res) => {
    const refreshToken = readRefreshCookie(req);
    if (!refreshToken) {
      throw new AppError("Refresh token is required", 401, "REFRESH_TOKEN_INVALID");
    }
    await new Promise<void>((resolve, reject) => {
      req.session.regenerate((error) => (error ? reject(error) : resolve()));
    });
    const rotated = await identitySessionService.rotateRefreshToken(refreshToken, {
      expressSessionId: req.sessionID,
      ip: req.ip || null,
      userAgent: req.get("user-agent") ?? null,
    });
    const user = await identityService.getById(rotated.userId);
    if (!user) {
      await identitySessionService.revokeCurrentSession(rotated.id);
      throw new UnauthorizedError("Session expired");
    }

    req.session.userId = rotated.userId;
    req.session.identityId = rotated.identityId;
    req.session.authSessionId = rotated.id;
    req.session.deviceId = rotated.deviceId;
    req.session.authenticatedAt = rotated.expiresAt.getTime() - SESSION_ABSOLUTE_TIMEOUT_MS;
    try {
      await saveSession(req);
    } catch (saveError) {
      try {
        await identitySessionService.revokeCurrentSession(rotated.id);
      } catch (revokeError) {
        throw new AggregateError(
          [saveError, revokeError],
          "Rotated session persistence failed and its identity session could not be revoked",
        );
      }
      throw saveError;
    }
    setRefreshCookie(res, rotated.refreshToken, rotated.expiresAt);
    res.setHeader("Cache-Control", "no-store");
    res.json(user);
  }),
);

router.delete(
  "/sessions",
  authenticate,
  route(async (req, res) => {
    await identitySessionService.revokeAllSessions(getAuthenticatedUserId(req));
    await destroySession(req);
    res.clearCookie("connect.sid");
    clearRefreshCookie(res);
    res.sendStatus(204);
  }),
);

router.delete(
  "/sessions/:sessionId",
  authenticate,
  route(async (req, res) => {
    const sessionId = routeParam(req.params.sessionId);
    await identitySessionService.revokeSession(getAuthenticatedUserId(req), sessionId);
    if (req.session.authSessionId === sessionId) {
      await destroySession(req);
      res.clearCookie("connect.sid");
      clearRefreshCookie(res);
    }
    res.sendStatus(204);
  }),
);

router.delete(
  "/identities/:identityId/sessions",
  authenticate,
  route(async (req, res) => {
    const { identityId } = identityIdParamSchema.parse(req.params);
    const revoked = await identitySessionService.revokeIdentitySessions(
      getAuthenticatedUserId(req),
      identityId,
    );
    if (req.session.identityId === identityId) {
      await destroySession(req);
      res.clearCookie("connect.sid");
      clearRefreshCookie(res);
    }
    res.json({ revoked });
  }),
);

router.post(
  "/magic-link/request",
  passwordResetLimiter,
  route(async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    await identityService.requestMagicLink(email);
    // Deliberately generic to prevent account enumeration.
    res.status(202).json({ message: "If the address is eligible, a sign-in link was sent." });
  }),
);

router.post(
  "/magic-link/consume",
  authLimiter,
  route(async (req, res) => {
    const { token } = tokenSchema.parse(req.body);
    const user = await identityService.consumeMagicLink(token, req.ip || null);
    await establishSession(req, res, user.id, "email", undefined, identityService, identitySessionService);
    res.json(user);
  }),
);

router.post(
  "/account-link/request",
  authenticate,
  authLimiter,
  route(async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    await identityService.requestAccountLink(getAuthenticatedUserId(req), email);
    res.status(202).json({ message: "A confirmation link was sent." });
  }),
);

router.post(
  "/account-link/consume",
  authLimiter,
  route(async (req, res) => {
    const { token } = tokenSchema.parse(req.body);
    const user = await identityService.consumeAccountLink(token, req.ip || null);
    await establishSession(req, res, user.id, "email", undefined, identityService, identitySessionService);
    res.json(user);
  }),
);

router.use(
  "/identity",
  createIdentityLinkRouter({ identityService, otpService }, authenticate),
);

router.post(
  "/otp/request",
  otpRequestLimiter,
  route(async (req, res) => {
    requireOtpLoginEnabled();
    const input = otpRequestSchema.parse(req.body);
    if (input.purpose === "identity_recovery") {
      throw new DomainError(
        "IDENTITY_RECOVERY_FLOW_REQUIRED",
        "Use the authenticated identity recovery flow",
      );
    }
    const challenge = await otpService.request(input, req.ip || null);
    res.status(202).json(challenge);
  }),
);

router.post(
  "/otp/verify",
  otpVerifyLimiter,
  route(async (req, res) => {
    requireOtpLoginEnabled();
    const input = otpVerifySchema.parse(req.body);
    const verified = await otpService.verify(input, req.ip || null, async (challenge) => {
      if (challenge.purpose === "link") {
        throw new DomainError("OTP_LINK_FLOW_REQUIRED", "Use the authenticated identity link flow");
      }
      if (
        challenge.purpose === "sign_in"
        && !input.name
        && !(await identityService.hasOtpIdentity(challenge.channel, challenge.destination))
      ) {
        throw new DomainError("OTP_NAME_REQUIRED", "A display name is required for a new OTP account");
      }
    });
    if (verified.purpose === "sign_in") {
      const user = await identityService.signInOtp(
        verified.channel,
        verified.destination,
        input.name,
      );
      await establishSession(
        req,
        res,
        user.id,
        verified.channel,
        verified.destination,
        identityService,
        identitySessionService,
      );
      res.setHeader("Cache-Control", "no-store");
      res.json(user);
      return;
    }
    res.sendStatus(204);
  }),
);

  return router;
}

export function createIdentityLinkRouter(
  dependencies: Pick<IdentityRouterDependencies, "identityService" | "otpService">,
  authenticate: RequestHandler = requireAuth,
): Router {
  const router = Router();
  const { identityService, otpService } = dependencies;

  router.post(
    "/link/request",
    authenticate,
    identityLinkRequestLimiter,
    route(async (req, res) => {
      const input = identityLinkRequestSchema.parse(req.body);
      const userId = getAuthenticatedUserId(req);
      try {
        await identityService.validateOtpIdentityLink(userId, input.channel, input.destination);
        const challenge = await otpService.request(
          { ...input, purpose: "link" },
          req.ip || null,
        );
        const request = await identityService.requestOtpIdentityLink(
          userId,
          {
            ...input,
            challengeId: challenge.challengeId,
            expiresAt: challenge.expiresAt,
            ip: req.ip || null,
          },
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(202).json({ challengeId: challenge.challengeId, ...request });
      } catch (error) {
        await auditIdentityLinkFailure(identityService, userId, {
          provider: input.channel,
          stage: "request",
          ip: req.ip || null,
        }, error);
        throw error;
      }
    }),
  );

  router.post(
    "/link/confirm",
    authenticate,
    identityLinkVerifyLimiter,
    route(async (req, res) => {
      const input = identityLinkConfirmSchema.parse(req.body);
      const userId = getAuthenticatedUserId(req);
      let provider: "telegram_otp" | "sms_otp" | undefined;
      try {
        const pending = await identityService.getPendingOtpIdentityLink(userId, input.linkToken);
        provider = pending.provider;
        if (
          pending.challengeId !== input.challengeId
          || pending.providerId !== normalizeOtpDestination(input.destination)
        ) {
          throw new DomainError("INVALID_AUTH_TOKEN", "Identity link request is invalid or expired");
        }

        const verified = await otpService.verify(
          {
            challengeId: input.challengeId,
            code: input.code,
            destination: input.destination,
          },
          req.ip || null,
          async (challenge) => {
            if (
              challenge.purpose !== "link"
              || challenge.channel !== pending.provider
              || normalizeOtpDestination(challenge.destination) !== pending.providerId
            ) {
              throw new DomainError("OTP_INVALID", "OTP is invalid, expired, or already used");
            }
          },
        );
        const identities = await identityService.confirmOtpIdentityLink(
          userId,
          input.linkToken,
          verified,
          req.ip || null,
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json({ identities });
      } catch (error) {
        await auditIdentityLinkFailure(identityService, userId, {
          provider,
          stage: "verify",
          ip: req.ip || null,
        }, error);
        throw error;
      }
    }),
  );
  return router;
}
