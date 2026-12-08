import type { Request, RequestHandler } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { db } from "../db/client";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";
import { adminRoleSchema, userRoleSchema, type AdminRole, type UserRole } from "../../lib/api-zod/src";
import { permissionResolver } from "../modules/rbac/rbac.composition";
import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_TOUCH_INTERVAL_MS,
} from "../config/session-policy";

export interface AuthenticatedUser {
  id: number;
  role: UserRole;
  permissions: string[];
  attributes: unknown;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthenticatedUser;
  }
}

export interface RbacSessionRecord {
  id: string;
  identityId: number;
  userId: number;
  expiresAt: Date;
  lastUsedAt?: Date | null;
  revokedAt: Date | null;
  role: string;
  isActive: boolean;
  attributes: unknown;
}

export interface RbacMiddlewareDependencies {
  findSession(sessionId: string): Promise<RbacSessionRecord | null>;
  resolvePermissions(role: UserRole): Promise<string[]>;
  allowTestUserForFixtures?: boolean;
}

const isTestRun = process.env.NODE_ENV === "test"
  || process.env.npm_lifecycle_event?.startsWith("test") === true;

function hasPermission(granted: string[], required: string): boolean {
  if (granted.includes(required)) return true;
  const separator = required.indexOf(".");
  return separator > 0 && granted.includes(`${required.slice(0, separator)}.*`);
}

export function createRbacMiddleware(dependencies: RbacMiddlewareDependencies) {
  async function loadUser(req: Request): Promise<AuthenticatedUser> {
    const userId = req.session?.userId;
    if (typeof userId !== "number" || !Number.isSafeInteger(userId) || userId <= 0) {
      throw new UnauthorizedError();
    }
    const identityId = req.session?.identityId;
    const authSessionId = req.session?.authSessionId;
    if (
      typeof identityId !== "number"
      || !Number.isSafeInteger(identityId)
      || identityId <= 0
      || typeof authSessionId !== "string"
      || authSessionId.length === 0
    ) {
      throw new UnauthorizedError();
    }
    if (dependencies.allowTestUserForFixtures && req.user?.id === userId) return req.user;

    const record = await dependencies.findSession(authSessionId);
    if (
      !record
      || record.userId !== userId
      || record.identityId !== identityId
      || record.revokedAt
      || record.expiresAt <= new Date()
      || (record.lastUsedAt !== undefined
        && record.lastUsedAt !== null
        && record.lastUsedAt.getTime() <= Date.now() - SESSION_IDLE_TIMEOUT_MS)
      || !record.isActive
    ) {
      throw new UnauthorizedError("Session is invalid or account is inactive");
    }

    const role = userRoleSchema.parse(record.role);
    const user: AuthenticatedUser = {
      id: record.userId,
      role,
      permissions: await dependencies.resolvePermissions(role),
      attributes: record.attributes,
    };
    req.user = user;
    return user;
  }

  return {
    requireAuthentication: asyncHandler(async (req, _res, next) => {
      await loadUser(req);
      next();
    }),

    requireRole: (...roles: AdminRole[]): RequestHandler =>
      asyncHandler(async (req, _res, next) => {
        const user = await loadUser(req);
        if (!adminRoleSchema.options.includes(user.role as AdminRole) || !roles.includes(user.role as AdminRole)) {
          return next(new ForbiddenError());
        }
        next();
      }),

    requirePermission: (...permissions: string[]): RequestHandler =>
      asyncHandler(async (req, _res, next) => {
        const user = await loadUser(req);
        if (!permissions.every((permission) => hasPermission(user.permissions, permission))) {
          return next(new ForbiddenError());
        }
        next();
      }),
  };
}

const defaultMiddleware = createRbacMiddleware({
  allowTestUserForFixtures: isTestRun,
  async findSession(sessionId) {
    const session = await db.authSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        identityId: true,
        expiresAt: true,
        lastUsedAt: true,
        revokedAt: true,
        identity: {
          select: {
            userId: true,
            user: { select: { role: true, isActive: true, attributes: true } },
          },
        },
      },
    });
    if (!session) return null;
    const now = new Date();
    let lastUsedAt = session.lastUsedAt;
    if (
      lastUsedAt.getTime() > now.getTime() - SESSION_IDLE_TIMEOUT_MS
      && now.getTime() - lastUsedAt.getTime() >= SESSION_TOUCH_INTERVAL_MS
    ) {
      const touched = await db.authSession.updateMany({
        where: {
          id: session.id,
          revokedAt: null,
          expiresAt: { gt: now },
          lastUsedAt: { gt: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS) },
        },
        data: { lastUsedAt: now },
      });
      if (touched.count !== 1) return null;
      lastUsedAt = now;
    }
    return {
      id: session.id,
      identityId: session.identityId,
      userId: session.identity.userId,
      expiresAt: session.expiresAt,
      lastUsedAt,
      revokedAt: session.revokedAt,
      role: session.identity.user.role,
      isActive: session.identity.user.isActive,
      attributes: session.identity.user.attributes,
    };
  },
  resolvePermissions: (role) => permissionResolver.resolve(role),
});

export const requireAuthentication = defaultMiddleware.requireAuthentication;
export const requireRole = defaultMiddleware.requireRole;
export const requirePermission = defaultMiddleware.requirePermission;
