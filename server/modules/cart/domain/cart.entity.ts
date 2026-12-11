export interface CartProductSnapshot {
  id: number;
  name: string;
  description: string;
  price: number;
  category: string;
  image: string;
  stock: number;
  material: string;
  materials: string[];
  warranty: string;
  origin: string;
  assembly: string;
  colors: string[];
  images: Array<{
    id: number;
    url: string;
    altText: string;
    position: number;
  }>;
}

export interface CartItem {
  id: number;
  userId: number;
  productId: number;
  quantity: number;
}

export interface CartItemWithProduct extends CartItem {
  product: CartProductSnapshot;
}

export interface CartItemOwnership {
  id: number;
  userId: number;
}

export interface CartItemInput {
  userId: number;
  productId: number;
  quantity: number;
}

export interface CartItemQuantityChange extends CartItemOwnership {
  quantity: number;
}
