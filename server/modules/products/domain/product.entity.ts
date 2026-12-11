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

export interface ProductListResult {
  items: Product[];
  total: number;
  nextCursor: number | null;
}
