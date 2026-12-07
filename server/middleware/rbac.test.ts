import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import { DEFAULT_PERMISSION_DEFINITIONS, DEFAULT_ROLE_PERMISSION_CODES } from "../../prisma/seed/rbac.seed";
import type { AdminRole, UserRole } from "../../lib/api-zod/src";
import { createRbacMiddleware } from "./rbac";
import { ForbiddenError, UnauthorizedError } from "../utils/errors";

const staffRoles: AdminRole[] = ["admin", "manager", "operator", "warehouse", "accountant"];

function requestFor(userId: number) {
  return { session: { userId } } as unknown as Request;
}

async function authorize(role: UserRole, permission: string, isActive = true) {
  const middleware = createRbacMiddleware({
    async findUser(userId) {
      return { id: userId, role, isActive, attributes: { branchId: "north" } };
    },
    async resolvePermissions(userRole) {
      return userRole === "user" ? [] : [...DEFAULT_ROLE_PERMISSION_CODES[userRole]];
    },
  });
  const req = requestFor(42);

  return new Promise<unknown>((resolve) => {
    middleware.requirePermission(permission)(
      req,
      {} as Response,
      (error?: unknown) => resolve(error),
    );
  });
}

test("permission middleware follows the seeded role matrix for every permission", async () => {
  for (const role of staffRoles) {
    const assigned = new Set(DEFAULT_ROLE_PERMISSION_CODES[role]);
    for (const { code } of DEFAULT_PERMISSION_DEFINITIONS) {
      const error = await authorize(role, code);
      assert.equal(
        error === undefined,
        assigned.has(code),
        `${role} ${assigned.has(code) ? "should allow" : "should deny"} ${code}`,
      );
    }
  }
});

test("permission middleware rejects missing sessions and inactive users", async () => {
  const middleware = createRbacMiddleware({
    async findUser(userId) {
      return { id: userId, role: "admin", isActive: false, attributes: null };
    },
    async resolvePermissions() {
      return ["staff.manage"];
    },
  });

  const inactive = await new Promise<unknown>((resolve) => {
    middleware.requirePermission("staff.manage")(
      requestFor(7),
      {} as Response,
      (error?: unknown) => resolve(error),
    );
  });
  assert.ok(inactive instanceof UnauthorizedError);

  const anonymous = await new Promise<unknown>((resolve) => {
    middleware.requirePermission("staff.manage")(
      requestFor(0),
      {} as Response,
      (error?: unknown) => resolve(error),
    );
  });
  assert.ok(anonymous instanceof UnauthorizedError);
});

test("permission middleware returns forbidden when the user lacks a permission", async () => {
  const error = await authorize("operator", "staff.manage");
  assert.ok(error instanceof ForbiddenError);
});

test("resource wildcard grants authorize actions only within the matching resource", async () => {
  const middleware = createRbacMiddleware({
    async findUser(userId) {
      return { id: userId, role: "manager", isActive: true, attributes: null };
    },
    async resolvePermissions() {
      return ["promo.*"];
    },
  });
  const req = requestFor(42);

  const allowed = await new Promise<unknown>((resolve) => {
    middleware.requirePermission("promo.write")(
      req,
      {} as Response,
      (error?: unknown) => resolve(error),
    );
  });
  assert.equal(allowed, undefined);

  const denied = await new Promise<unknown>((resolve) => {
    middleware.requirePermission("finance.read")(
      req,
      {} as Response,
      (error?: unknown) => resolve(error),
    );
  });
  assert.ok(denied instanceof ForbiddenError);
});

test("authenticated request users are reused only for the matching session identity", async () => {
  let lookups = 0;
  const middleware = createRbacMiddleware({
    async findUser(userId) {
      lookups += 1;
      return { id: userId, role: "user", isActive: true, attributes: null };
    },
    async resolvePermissions() {
      return [];
    },
  });
  const req = requestFor(42);
  req.user = {
    id: 42,
    role: "admin",
    permissions: ["staff.manage"],
    attributes: null,
  };

  await new Promise<void>((resolve, reject) => {
    middleware.requireAuthentication(req, {} as Response, (error?: unknown) => {
      if (error) reject(error);
      else resolve();
    });
  });
  assert.equal(lookups, 0);

  req.session.userId = 43;
  const mismatchError = await new Promise<unknown>((resolve) => {
    middleware.requireAuthentication(req, {} as Response, (nextError?: unknown) => resolve(nextError));
  });
  assert.equal(mismatchError, undefined);
  assert.equal(lookups, 1);
  assert.equal(req.user?.id, 43);
});
