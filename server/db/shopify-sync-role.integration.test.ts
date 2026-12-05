import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "pg";

const roleUrl = process.env.SHOPIFY_SYNC_ROLE_TEST_DATABASE_URL;

if (!roleUrl) {
  throw new Error("Set SHOPIFY_SYNC_ROLE_TEST_DATABASE_URL to a disposable database");
}

test("Shopify sync database role is read-only and limited to products", async () => {
  const url = new URL(roleUrl);
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(url.hostname));
  assert.equal(url.pathname, "/emebel_test");
  assert.equal(url.port, "55437");
  assert.equal(url.username, "emebel_shopify_sync");

  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const profile = await client.query<{
      isExpectedRole: boolean;
      isSuperuser: boolean;
      canCreateDatabase: boolean;
      canCreateRoles: boolean;
      canCreateInPublic: boolean;
      canSelectProducts: boolean;
      canInsertProducts: boolean;
      canUpdateProducts: boolean;
      canDeleteProducts: boolean;
    }>(`
      SELECT
        current_user = 'emebel_shopify_sync' AS "isExpectedRole",
        role.rolsuper AS "isSuperuser",
        role.rolcreatedb AS "canCreateDatabase",
        role.rolcreaterole AS "canCreateRoles",
        has_schema_privilege(current_user, 'public', 'CREATE') AS "canCreateInPublic",
        has_table_privilege(current_user, 'public.products', 'SELECT') AS "canSelectProducts",
        has_table_privilege(current_user, 'public.products', 'INSERT') AS "canInsertProducts",
        has_table_privilege(current_user, 'public.products', 'UPDATE') AS "canUpdateProducts",
        has_table_privilege(current_user, 'public.products', 'DELETE') AS "canDeleteProducts"
      FROM pg_roles AS role
      WHERE role.rolname = current_user
    `);
    assert.deepEqual(profile.rows[0], {
      isExpectedRole: true,
      isSuperuser: false,
      canCreateDatabase: false,
      canCreateRoles: false,
      canCreateInPublic: false,
      canSelectProducts: true,
      canInsertProducts: false,
      canUpdateProducts: false,
      canDeleteProducts: false,
    });

    await client.query("SELECT id FROM public.products LIMIT 0");
    await assert.rejects(
      client.query("SELECT id FROM public.users LIMIT 0"),
      /permission denied/i,
    );
    await assert.rejects(
      client.query(
        "INSERT INTO public.products (name, description, price, category, image) VALUES ('Forbidden', '', 1, 'test', '')",
      ),
      /permission denied/i,
    );
    await assert.rejects(
      client.query("CREATE TABLE public.shopify_sync_forbidden_probe (id integer)"),
      /permission denied/i,
    );
  } finally {
    await client.end();
  }
});
