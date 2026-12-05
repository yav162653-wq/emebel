import rateLimit, { type Options } from "express-rate-limit";
import type { Request, Response } from "express";
import {
  getRateLimitStoreFactory,
  type RateLimitStoreFactory,
} from "../config/rateLimitStore";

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
  apiLimiter,
  adminLimiter,
  orderLimiter,
  reviewLimiter,
} = createRateLimiters(getRateLimitStoreFactory());
