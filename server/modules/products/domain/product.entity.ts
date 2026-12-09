export interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  currency: string;
  category: string;
  image: string;
  stock: number;
  material: string;
  warranty: string;
  origin: string;
  assembly: string;
  colors: string[];
}

export interface ProductListResult {
  items: Product[];
  total: number;
  nextCursor: number | null;
}
