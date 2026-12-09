import { AppError, ConflictError, ValidationError } from "../../../utils/errors";
import type { ProductCatalogRepository } from "../domain/product-catalog.repository";
import type { ShopifyStorefrontGateway } from "../domain/shopify-storefront.gateway";
import type {
  CheckoutItem,
  ProductSnapshot,
  ShopifyProduct,
} from "../domain/shopify.entity";
import type { ShopifyCheckoutDto } from "./shopify.dto";
import { SHOPIFY_CHECKOUT_CURRENCY } from "../../../../shared/currency";

export interface ShopifyServiceDependencies {
  productCatalog: ProductCatalogRepository;
  storefront: ShopifyStorefrontGateway;
  productCurrencyEnabled?: boolean;
}

function normalizeName(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function buildCheckoutItems(
  dto: ShopifyCheckoutDto,
  products: ProductSnapshot[],
): CheckoutItem[] {
  const productIds = Array.from(new Set(dto.items.map((item) => item.productId)));
  if (products.length !== productIds.length) {
    throw new ValidationError("One or more products not found");
  }

  const productsById = new Map(products.map((product) => [product.id, product]));
  return dto.items.map((item) => {
    const product = productsById.get(item.productId);
    if (!product) {
      throw new ValidationError("One or more products not found");
    }
    return { product, quantity: item.quantity };
  });
}

function buildCartLines(items: CheckoutItem[], shopifyProducts: ShopifyProduct[]) {
  const productsByName = new Map(
    shopifyProducts.map((product) => [normalizeName(product.title), product]),
  );

  return items.map(({ product, quantity }) => {
    if (product.stock < quantity) {
      throw new ValidationError(`Insufficient stock for "${product.name}"`);
    }

    const shopifyProduct = productsByName.get(normalizeName(product.name));
    if (!shopifyProduct) {
      throw new AppError(
        `Product "${product.name}" is not published in Shopify yet`,
        503,
        "SHOPIFY_CATALOG_NOT_READY",
      );
    }

    const variant = shopifyProduct.variants.nodes.find(
      (candidate) => candidate.availableForSale,
    );
    if (!variant) {
      throw new ConflictError(`Product "${product.name}" is currently unavailable`);
    }

    const priceInCents = Math.round(Number(variant.price.amount) * 100);
    if (variant.price.currencyCode !== "USD" || priceInCents !== product.price) {
      throw new AppError(
        `Price or currency mismatch for "${product.name}". Please contact support.`,
        409,
        "SHOPIFY_PRICE_MISMATCH",
      );
    }

    return { merchandiseId: variant.id, quantity };
  });
}

export function createShopifyService({
  productCatalog,
  storefront,
  productCurrencyEnabled = false,
}: ShopifyServiceDependencies) {
  return {
    async createCheckoutUrl(dto: ShopifyCheckoutDto): Promise<string> {
      const productIds = Array.from(new Set(dto.items.map((item) => item.productId)));
      const products = await productCatalog.findProductsByIds(productIds);
      const checkoutItems = buildCheckoutItems(dto, products);
      const unsupportedCurrency = checkoutItems.find(
        ({ product }) => product.currency !== SHOPIFY_CHECKOUT_CURRENCY,
      );
      if (unsupportedCurrency) {
        if (!productCurrencyEnabled) {
          throw new AppError(
            "Checkout for non-USD products is disabled",
            409,
            "PRODUCT_CURRENCY_DISABLED",
          );
        }
        throw new AppError(
          `Shopify checkout does not support ${unsupportedCurrency.product.currency} products yet`,
          409,
          "SHOPIFY_CURRENCY_UNSUPPORTED",
        );
      }
      const shopifyProducts = await storefront.getProducts();
      const lines = buildCartLines(checkoutItems, shopifyProducts);

      const input = {
        lines,
        ...(dto.email ? { buyerIdentity: { email: dto.email } } : {}),
      };
      const result = await storefront.createCart(input);
      const error = result.userErrors[0];
      if (error) {
        throw new AppError(error.message, 502, "SHOPIFY_CHECKOUT_ERROR");
      }

      if (!result.checkoutUrl) {
        throw new AppError(
          "Shopify did not return a checkout URL",
          502,
          "SHOPIFY_CHECKOUT_ERROR",
        );
      }

      const checkoutUrl = new URL(result.checkoutUrl);
      if (process.env.NODE_ENV !== "production") {
        checkoutUrl.searchParams.set("channel", "online_store");
      }

      return checkoutUrl.toString();
    },
  };
}
