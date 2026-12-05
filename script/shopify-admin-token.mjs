import { readFile } from "node:fs/promises";

export class ShopifyAdminSecretError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ShopifyAdminSecretError";
    this.code = code;
  }
}

export async function resolveShopifyAdminToken(environment = process.env) {
  const filePath = environment.SHOPIFY_ADMIN_ACCESS_TOKEN_FILE;
  if (!filePath) {
    const token = environment.SHOPIFY_ADMIN_ACCESS_TOKEN?.trim();
    return token || undefined;
  }

  let token;
  try {
    token = (await readFile(filePath, "utf8")).trim();
  } catch {
    throw new ShopifyAdminSecretError(
      "SHOPIFY_SECRET_UNAVAILABLE",
      "Shopify Admin API token file could not be read",
    );
  }

  if (!token) {
    throw new ShopifyAdminSecretError(
      "SHOPIFY_SECRET_UNAVAILABLE",
      "Shopify Admin API token file is empty",
    );
  }

  return token;
}
