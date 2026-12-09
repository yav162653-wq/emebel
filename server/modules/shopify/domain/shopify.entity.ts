export interface ProductSnapshot {
  id: number;
  name: string;
  price: number;
  currency: string;
  stock: number;
}

export interface CheckoutItem {
  product: ProductSnapshot;
  quantity: number;
}

export interface Variant {
  id: string;
  availableForSale: boolean;
  price: {
    amount: string;
    currencyCode: string;
  };
}

export interface ShopifyProduct {
  title: string;
  variants: { nodes: Variant[] };
}

export interface ShopifyCartLine {
  merchandiseId: string;
  quantity: number;
}

export interface ShopifyCartInput {
  lines: ShopifyCartLine[];
  buyerIdentity?: { email: string };
}

export interface ShopifyCartResult {
  checkoutUrl: string | null;
  userErrors: Array<{ field?: string[]; message: string }>;
}
