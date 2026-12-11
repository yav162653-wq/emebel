import rateLimit, { type Options } from "express-rate-limit";
import type { Request, Response } from "express";
import {
  getRateLimitStoreFactory,
  type RateLimitStoreFactory,
} from "../config/rateLimitStore";
import { env } from "../config/env";

function rateLimitHandler(code: string) {
  return (_req: Request, res: Response) => {
    const requestId: string = res.locals["requestId"] ?? "unknown";
    res.status(429).json({ code, requestId });
  };
}

const baseOpts: Partial<Options> = {
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: false,
};

export function createRateLimiters(storeFactory?: RateLimitStoreFactory) {
  function createLimiter(
    limiterName: string,
    options: Partial<Options>,
  ) {
    return rateLimit({
      ...baseOpts,
      ...(storeFactory ? { store: storeFactory(limiterName) } : {}),
      ...options,
    });
  }

  return {
    globalLimiter: createLimiter("global", {
      windowMs: 15 * 60 * 1000,
      max: 300,
      handler: rateLimitHandler("RATE_LIMITED"),
      skip: (req) => req.path.startsWith("/__"),
    }),
    authLimiter: createLimiter("auth", {
      windowMs: 15 * 60 * 1000,
      max: 15,
      handler: rateLimitHandler(
        "AUTH_RATE_LIMITED",
      ),
      skipSuccessfulRequests: true,
    }),
    loginLimiter: createLimiter("auth-login", {
      windowMs: env.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_LOGIN_RATE_LIMIT_MAX,
      handler: rateLimitHandler("LOGIN_RATE_LIMITED"),
      skipSuccessfulRequests: true,
    }),
    otpRequestLimiter: createLimiter("auth-otp-request", {
      windowMs: env.AUTH_OTP_REQUEST_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_OTP_REQUEST_RATE_LIMIT_MAX,
      handler: rateLimitHandler("OTP_REQUEST_RATE_LIMITED"),
    }),
    otpVerifyLimiter: createLimiter("auth-otp-verify", {
      windowMs: env.AUTH_OTP_VERIFY_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_OTP_VERIFY_RATE_LIMIT_MAX,
      handler: rateLimitHandler("OTP_VERIFY_RATE_LIMITED"),
    }),
    identityLinkRequestLimiter: createLimiter("identity-link-request", {
      windowMs: env.IDENTITY_LINK_REQUEST_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_LINK_REQUEST_RATE_LIMIT_MAX,
      handler: rateLimitHandler(
        "IDENTITY_LINK_REQUEST_RATE_LIMITED",
      ),
    }),
    identityLinkVerifyLimiter: createLimiter("identity-link-verify", {
      windowMs: env.IDENTITY_LINK_VERIFY_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_LINK_VERIFY_RATE_LIMIT_MAX,
      handler: rateLimitHandler(
        "IDENTITY_LINK_VERIFY_RATE_LIMITED",
      ),
    }),
    identityRecoveryRequestLimiter: createLimiter("identity-recovery-request", {
      windowMs: env.IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_MAX,
      handler: rateLimitHandler("IDENTITY_RECOVERY_REQUEST_RATE_LIMITED"),
    }),
    identityRecoveryVerifyLimiter: createLimiter("identity-recovery-verify", {
      windowMs: env.IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_MAX,
      handler: rateLimitHandler("IDENTITY_RECOVERY_VERIFY_RATE_LIMITED"),
    }),
    passwordResetLimiter: createLimiter("auth-password-reset", {
      windowMs: env.AUTH_PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_PASSWORD_RESET_RATE_LIMIT_MAX,
      handler: rateLimitHandler("PASSWORD_RESET_RATE_LIMITED"),
    }),
    apiLimiter: createLimiter("api", {
      windowMs: 15 * 60 * 1000,
      max: 150,
      handler: rateLimitHandler("RATE_LIMITED"),
    }),
    adminLimiter: createLimiter("admin", {
      windowMs: 15 * 60 * 1000,
      max: 30,
      handler: rateLimitHandler("ADMIN_RATE_LIMITED"),
    }),
    orderLimiter: createLimiter("orders", {
      windowMs: 15 * 60 * 1000,
      max: 10,
      handler: rateLimitHandler("ORDER_RATE_LIMITED"),
    }),
    reviewLimiter: createLimiter("reviews", {
      windowMs: 60 * 60 * 1000,
      max: 5,
      handler: rateLimitHandler("REVIEW_RATE_LIMITED"),
    }),
  };
}

export const {
  globalLimiter,
  authLimiter,
  loginLimiter,
  otpRequestLimiter,
  otpVerifyLimiter,
  identityLinkRequestLimiter,
  identityLinkVerifyLimiter,
  identityRecoveryRequestLimiter,
  identityRecoveryVerifyLimiter,
  passwordResetLimiter,
  apiLimiter,
  adminLimiter,
  orderLimiter,
  reviewLimiter,
} = createRateLimiters(getRateLimitStoreFactory());
