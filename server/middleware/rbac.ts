import type { Request, RequestHandler } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { db } from "../db/client";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";
import { adminRoleSchema, userRoleSchema, type AdminRole, type UserRole } from "../../lib/api-zod/src";
import { permissionResolver } from "../modules/rbac/rbac.composition";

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

export interface RbacUserRecord {
  id: number;
  role: string;
  isActive: boolean;
  attributes: unknown;
}

export interface RbacMiddlewareDependencies {
  findUser(userId: number): Promise<RbacUserRecord | null>;
  resolvePermissions(role: UserRole): Promise<string[]>;
}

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
    if (req.user?.id === userId) return req.user;

    const record = await dependencies.findUser(userId);
    if (!record || !record.isActive) throw new UnauthorizedError("Account is inactive");

    const role = userRoleSchema.parse(record.role);
    const user: AuthenticatedUser = {
      id: record.id,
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
  async findUser(userId) {
    return db.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isActive: true, attributes: true },
    });
  },
  resolvePermissions: (role) => permissionResolver.resolve(role),
});

export const requireAuthentication = defaultMiddleware.requireAuthentication;
export const requireRole = defaultMiddleware.requireRole;
export const requirePermission = defaultMiddleware.requirePermission;
