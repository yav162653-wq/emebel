import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { DomainError } from "../../../../packages/kernel/src";
import {
  identityRecoveryRequestSchema,
  identityRecoveryVerifySchema,
} from "../../../../lib/api-zod/src";
import { AppError } from "../../../utils/errors";
import { asyncHandler } from "../../../utils/asyncHandler";
import {
  identityRecoveryRequestLimiter,
  identityRecoveryVerifyLimiter,
} from "../../../middleware/rateLimiter";
import { getAuthenticatedUserId, requireAuth } from "../../../middleware/auth";
import type { IdentityRecoveryService } from "../application/identity-recovery.service";

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function mapRecoveryError(error: unknown): unknown {
  if (!(error instanceof DomainError)) return error;
  const statusByCode: Record<string, number> = {
    INVALID_CREDENTIALS: 401,
    IDENTITY_RECOVERY_DISABLED: 501,
    IDENTITY_RECOVERY_NOT_ALLOWED: 403,
    IDENTITY_RECOVERY_NOT_ELIGIBLE: 409,
    IDENTITY_RECOVERY_INVALID: 400,
    IDENTITY_RECOVERY_REQUEST_RATE_LIMITED: 429,
    IDENTITY_RECOVERY_VERIFY_RATE_LIMITED: 429,
    OTP_RATE_LIMITED: 429,
    OTP_INVALID: 400,
    OTP_PROVIDER_NOT_IMPLEMENTED: 501,
    OTP_PROVIDER_UNAVAILABLE: 503,
  };
  return new AppError(error.message, statusByCode[error.code] ?? 400, error.code);
}

function route(handler: Handler) {
  return asyncHandler(async (req, res, next) => {
    try {
      await handler(req, res, next);
    } catch (error) {
      next(mapRecoveryError(error));
    }
  });
}

export function createIdentityRecoveryRouter(
  service: Pick<IdentityRecoveryService, "getConfig" | "request" | "verify">,
  authenticate: RequestHandler = requireAuth,
): Router {
  const router = Router();

  router.get(
    "/config",
    route(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(service.getConfig());
    }),
  );

  router.post(
    "/request",
    authenticate,
    identityRecoveryRequestLimiter,
    route(async (req, res) => {
      const input = identityRecoveryRequestSchema.parse(req.body);
      const challenge = await service.request(
        getAuthenticatedUserId(req),
        input,
        req.ip || null,
      );
      res.setHeader("Cache-Control", "no-store");
      res.status(202).json({
        challengeId: challenge.challengeId,
        expiresAt: challenge.expiresAt.toISOString(),
      });
    }),
  );

  router.post(
    "/verify",
    authenticate,
    identityRecoveryVerifyLimiter,
    route(async (req, res) => {
      const input = identityRecoveryVerifySchema.parse(req.body);
      await service.verify(getAuthenticatedUserId(req), input, req.ip || null);
      res.setHeader("Cache-Control", "no-store");
      res.status(200).json({ recovered: true });
    }),
  );

  return router;
}
