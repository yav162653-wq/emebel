import {
  shopifyStorefrontRequest,
  ShopifyStorefrontError,
} from "../../../config/shopifyStorefrontClient";
import { applicationMetrics } from "../../../config/metrics";
import { AppError } from "../../../utils/errors";
import type { ShopifyStorefrontGateway } from "../domain/shopify-storefront.gateway";
import type {
  ShopifyCartInput,
  ShopifyCartResult,
  ShopifyProduct,
} from "../domain/shopify.entity";

type StorefrontRequester = typeof shopifyStorefrontRequest;

const PRODUCTS_QUERY = `#graphql
  query ProductsForCheckout {
    products(first: 250) {
      nodes {
        title
        variants(first: 20) {
          nodes {
            id
            availableForSale
            price {
              amount
              currencyCode
            }
          }
        }
      }
    }
  }
`;

const CART_CREATE_MUTATION = `#graphql
  mutation CartCreate($input: CartInput!) {
    cartCreate(input: $input) {
      cart {
        id
        checkoutUrl
      }
      userErrors {
        field
        message
      }
    }
  }
`;

export class ShopifyStorefrontGatewayAdapter implements ShopifyStorefrontGateway {
  constructor(
    private readonly request: StorefrontRequester = shopifyStorefrontRequest,
  ) {}

  private async storefrontRequest<T>(
    query: string,
    variables?: Record<string, unknown>,
  ): Promise<T> {
    try {
      return await this.request<T>(query, variables);
    } catch (error) {
      if (error instanceof ShopifyStorefrontError) {
        applicationMetrics.recordProviderFailure("shopify", error.code);
        throw new AppError(error.message, error.statusCode, error.code);
      }
      throw error;
    }
  }

  async getProducts(): Promise<ShopifyProduct[]> {
    const data = await this.storefrontRequest<{
      products: { nodes: ShopifyProduct[] };
    }>(PRODUCTS_QUERY);

    return data.products.nodes;
  }

  async createCart(input: ShopifyCartInput): Promise<ShopifyCartResult> {
    const data = await this.storefrontRequest<{
      cartCreate: {
        cart: { checkoutUrl: string } | null;
        userErrors: Array<{ field?: string[]; message: string }>;
      };
    }>(CART_CREATE_MUTATION, { input });

    return {
      checkoutUrl: data.cartCreate.cart?.checkoutUrl ?? null,
      userErrors: data.cartCreate.userErrors,
    };
  }
}
