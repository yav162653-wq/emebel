import assert from "node:assert/strict";
import test from "node:test";
import type { AdminRole } from "../../../../lib/api-zod/src";
import { startHttpTestServer } from "../../../test-utils/http";
import { NotFoundError } from "../../../utils/errors";
import { createRbacRouter } from "./rbac.router";

function createService() {
  const updates: Array<{ role: AdminRole; permissions: string[] }> = [];
  const service = {
    async listPermissions() {
      return [{ code: "product.read", description: "View products" }];
    },
    async getRolePermissions(role: AdminRole) {
      return { role, permissions: ["product.read"] };
    },
    async setRolePermissions(role: AdminRole, permissions: string[]) {
      if (permissions.includes("unknown.read")) throw new NotFoundError("Permission unknown.read");
      updates.push({ role, permissions });
      return { role, permissions };
    },
  };
  return { service, updates };
}

const allowPermission = () => (_req: unknown, _res: unknown, next: (error?: unknown) => void) => next();

test("RBAC routes expose roles and DB permission records", async (t) => {
  const { service } = createService();
  const baseUrl = await startHttpTestServer(
    t,
    createRbacRouter(service, allowPermission),
    { mountPath: "/api/rbac", userId: 7 },
  );

  const roles = await fetch(`${baseUrl}/api/rbac/roles`);
  assert.equal(roles.status, 200);
  assert.deepEqual(await roles.json(), ["admin", "manager", "operator", "warehouse", "accountant"]);

  const permissions = await fetch(`${baseUrl}/api/rbac/permissions`);
  assert.equal(permissions.status, 200);
  assert.deepEqual(await permissions.json(), [
    { code: "product.read", description: "View products" },
  ]);
});

test("RBAC routes validate role path and permission updates before calling the service", async (t) => {
  const { service, updates } = createService();
  const baseUrl = await startHttpTestServer(
    t,
    createRbacRouter(service, allowPermission),
    { mountPath: "/api/rbac", userId: 7 },
  );

  const invalidRole = await fetch(`${baseUrl}/api/rbac/roles/not-a-role/permissions`);
  assert.equal(invalidRole.status, 400);

  const valid = await fetch(`${baseUrl}/api/rbac/roles/manager/permissions`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ permissions: ["product.read"] }),
  });
  assert.equal(valid.status, 200);
  assert.deepEqual(updates, [{ role: "manager", permissions: ["product.read"] }]);

  const duplicate = await fetch(`${baseUrl}/api/rbac/roles/manager/permissions`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ permissions: ["product.read", "product.read"] }),
  });
  assert.equal(duplicate.status, 400);
  assert.equal(updates.length, 1);
});
