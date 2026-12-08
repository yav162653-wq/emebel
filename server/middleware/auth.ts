import type { Request } from "express";
import { UnauthorizedError } from "../utils/errors";
import { requirePermission, requireRole, requireAuthentication } from "./rbac";

declare module "express-session" {
  interface SessionData {
    userId?: number;
    identityId?: number;
    authSessionId?: string;
    deviceId?: string;
    authenticatedAt?: number;
    externalAuthStates?: Array<{ provider: string; stateHash: string }>;
  }
}

export const requireAuth = requireAuthentication;

export function getAuthenticatedUserId(req: Request): number {
  const userId = req.session?.userId;
  if (typeof userId !== "number" || !Number.isSafeInteger(userId) || userId <= 0) {
    throw new UnauthorizedError();
  }
  return userId;
}

export const requireAdmin = requirePermission("staff.manage");
export { requirePermission, requireRole };
