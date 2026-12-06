import type {
  ShopifyCartInput,
  ShopifyCartResult,
  ShopifyProduct,
} from "./shopify.entity";

export interface ShopifyStorefrontGateway {
  getProducts(): Promise<ShopifyProduct[]>;
  createCart(input: ShopifyCartInput): Promise<ShopifyCartResult>;
}
