import rateLimit, { type Options } from "express-rate-limit";
import type { Request, Response } from "express";
import {
  getRateLimitStoreFactory,
  type RateLimitStoreFactory,
} from "../config/rateLimitStore";
import { env } from "../config/env";

function rateLimitHandler(errorText: string, code: string) {
  return (_req: Request, res: Response) => {
    const requestId: string = res.locals["requestId"] ?? "unknown";
    res.status(429).json({ error: errorText, code, requestId });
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
      handler: rateLimitHandler("Too many requests, please try again later.", "RATE_LIMITED"),
      skip: (req) => req.path.startsWith("/__"),
    }),
    authLimiter: createLimiter("auth", {
      windowMs: 15 * 60 * 1000,
      max: 15,
      handler: rateLimitHandler(
        "Too many authentication attempts. Try again in 15 minutes.",
        "AUTH_RATE_LIMITED",
      ),
      skipSuccessfulRequests: true,
    }),
    loginLimiter: createLimiter("auth-login", {
      windowMs: env.AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_LOGIN_RATE_LIMIT_MAX,
      handler: rateLimitHandler("Too many login attempts. Try again later.", "LOGIN_RATE_LIMITED"),
      skipSuccessfulRequests: true,
    }),
    otpRequestLimiter: createLimiter("auth-otp-request", {
      windowMs: env.AUTH_OTP_REQUEST_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_OTP_REQUEST_RATE_LIMIT_MAX,
      handler: rateLimitHandler("Too many OTP requests. Try again later.", "OTP_REQUEST_RATE_LIMITED"),
    }),
    otpVerifyLimiter: createLimiter("auth-otp-verify", {
      windowMs: env.AUTH_OTP_VERIFY_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_OTP_VERIFY_RATE_LIMIT_MAX,
      handler: rateLimitHandler("Too many OTP verification attempts. Try again later.", "OTP_VERIFY_RATE_LIMITED"),
    }),
    identityLinkRequestLimiter: createLimiter("identity-link-request", {
      windowMs: env.IDENTITY_LINK_REQUEST_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_LINK_REQUEST_RATE_LIMIT_MAX,
      handler: rateLimitHandler(
        "Too many identity link requests. Try again later.",
        "IDENTITY_LINK_REQUEST_RATE_LIMITED",
      ),
    }),
    identityLinkVerifyLimiter: createLimiter("identity-link-verify", {
      windowMs: env.IDENTITY_LINK_VERIFY_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_LINK_VERIFY_RATE_LIMIT_MAX,
      handler: rateLimitHandler(
        "Too many identity link verification attempts. Try again later.",
        "IDENTITY_LINK_VERIFY_RATE_LIMITED",
      ),
    }),
    identityRecoveryRequestLimiter: createLimiter("identity-recovery-request", {
      windowMs: env.IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_MAX,
      handler: rateLimitHandler(
        "Too many identity recovery requests. Try again later.",
        "IDENTITY_RECOVERY_REQUEST_RATE_LIMITED",
      ),
    }),
    identityRecoveryVerifyLimiter: createLimiter("identity-recovery-verify", {
      windowMs: env.IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_MAX,
      handler: rateLimitHandler(
        "Too many identity recovery verification attempts. Try again later.",
        "IDENTITY_RECOVERY_VERIFY_RATE_LIMITED",
      ),
    }),
    passwordResetLimiter: createLimiter("auth-password-reset", {
      windowMs: env.AUTH_PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS * 1000,
      max: env.AUTH_PASSWORD_RESET_RATE_LIMIT_MAX,
      handler: rateLimitHandler("Too many password recovery attempts. Try again later.", "PASSWORD_RESET_RATE_LIMITED"),
    }),
    apiLimiter: createLimiter("api", {
      windowMs: 15 * 60 * 1000,
      max: 150,
      handler: rateLimitHandler("Too many requests, please try again later.", "RATE_LIMITED"),
    }),
    adminLimiter: createLimiter("admin", {
      windowMs: 15 * 60 * 1000,
      max: 30,
      handler: rateLimitHandler(
        "Too many admin requests. Try again in 15 minutes.",
        "ADMIN_RATE_LIMITED",
      ),
    }),
    orderLimiter: createLimiter("orders", {
      windowMs: 15 * 60 * 1000,
      max: 10,
      handler: rateLimitHandler(
        "Too many order requests. Try again in 15 minutes.",
        "ORDER_RATE_LIMITED",
      ),
    }),
    reviewLimiter: createLimiter("reviews", {
      windowMs: 60 * 60 * 1000,
      max: 5,
      handler: rateLimitHandler(
        "Too many review submissions. Try again in an hour.",
        "REVIEW_RATE_LIMITED",
      ),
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
