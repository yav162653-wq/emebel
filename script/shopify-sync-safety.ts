export class ShopifySyncSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShopifySyncSafetyError";
  }
}

export type ShopifySyncScope = {
  shopDomain: string;
  requestedNames?: string[];
};

export function assertShopifySyncDatabaseRole(databaseRole: string): void {
  if (databaseRole !== "emebel_shopify_sync") {
    throw new ShopifySyncSafetyError(
      "Shopify catalog sync requires the read-only emebel_shopify_sync database role",
    );
  }
}

type ShopifySyncEnvironment = {
  SHOPIFY_SHOP_DOMAIN?: string;
  SHOPIFY_SYNC_CONFIRM_DOMAIN?: string;
  SHOPIFY_SYNC_NAMES?: string;
  SHOPIFY_SYNC_ALL?: string;
};

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function getShopifySyncScope(
  environment: ShopifySyncEnvironment,
): ShopifySyncScope {
  const shopDomain = environment.SHOPIFY_SHOP_DOMAIN?.trim();
  const confirmedDomain = environment.SHOPIFY_SYNC_CONFIRM_DOMAIN?.trim();
  if (!shopDomain || !confirmedDomain || normalize(shopDomain) !== normalize(confirmedDomain)) {
    throw new ShopifySyncSafetyError(
      "Set SHOPIFY_SYNC_CONFIRM_DOMAIN to exactly match SHOPIFY_SHOP_DOMAIN",
    );
  }

  const allSetting = environment.SHOPIFY_SYNC_ALL;
  if (allSetting !== undefined && allSetting !== "true" && allSetting !== "false") {
    throw new ShopifySyncSafetyError("SHOPIFY_SYNC_ALL must be true or false");
  }

  const requestedNames = (environment.SHOPIFY_SYNC_NAMES ?? "")
    .split("|")
    .map(normalize)
    .filter(Boolean);
  const syncAll = allSetting === "true";

  if (syncAll && requestedNames.length > 0) {
    throw new ShopifySyncSafetyError(
      "Set SHOPIFY_SYNC_NAMES or SHOPIFY_SYNC_ALL=true, not both",
    );
  }
  if (!syncAll && requestedNames.length === 0) {
    throw new ShopifySyncSafetyError(
      "Set SHOPIFY_SYNC_NAMES to one or more products; full sync requires SHOPIFY_SYNC_ALL=true",
    );
  }

  return {
    shopDomain,
    ...(syncAll ? {} : { requestedNames: [...new Set(requestedNames)] }),
  };
}

export function selectShopifyProducts<T extends { name: string }>(
  products: T[],
  requestedNames?: string[],
): T[] {
  if (!requestedNames) return products;

  const normalizedNames = new Set(
    products.map((product) => normalize(product.name)),
  );
  const missingNames = requestedNames.filter((name) => !normalizedNames.has(name));
  if (missingNames.length > 0) {
    throw new ShopifySyncSafetyError(
      `Requested products were not found in the local catalog: ${missingNames.join(", ")}`,
    );
  }

  const selectedNames = new Set(requestedNames);
  return products.filter((product) => selectedNames.has(normalize(product.name)));
}
