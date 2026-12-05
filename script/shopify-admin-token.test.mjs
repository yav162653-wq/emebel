import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  resolveShopifyAdminToken,
  ShopifyAdminSecretError,
} from "./shopify-admin-token.mjs";

test("reads and trims the Admin API token from a secret file", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "emebel-shopify-secret-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const filePath = join(directory, "admin-token");
  await writeFile(filePath, "test-admin-token\r\n", "utf8");

  assert.equal(
    await resolveShopifyAdminToken({ SHOPIFY_ADMIN_ACCESS_TOKEN_FILE: filePath }),
    "test-admin-token",
  );
});

test("reports an unavailable token file without exposing its path", async () => {
  const filePath = join(tmpdir(), `missing-shopify-token-${Date.now()}`);

  await assert.rejects(
    resolveShopifyAdminToken({ SHOPIFY_ADMIN_ACCESS_TOKEN_FILE: filePath }),
    (error) => error instanceof ShopifyAdminSecretError
      && error.code === "SHOPIFY_SECRET_UNAVAILABLE"
      && !error.message.includes(filePath),
  );
});

test("preserves direct environment-token support for local script use", async () => {
  assert.equal(
    await resolveShopifyAdminToken({ SHOPIFY_ADMIN_ACCESS_TOKEN: " local-token " }),
    "local-token",
  );
});
