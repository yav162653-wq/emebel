import type {
  AdminProductImageUpdate,
  AdminProductUpdate,
  AdminStatsResponse,
  OrderStatus,
  ProductResponse,
} from "../../../../lib/api-zod/src";
import type {
  ProductImageUploadCreate,
  ProductImageUploadIntent,
} from "../../product-media/domain/product-media.entity";

export type AdminStats = AdminStatsResponse;
export type AdminProduct = ProductResponse;

export interface AdminInventoryItem {
  id: number;
  name: string;
  stock: number;
  priceCents: number;
  currency: string;
}

export interface AdminOutOfStockItem {
  id: number;
  name: string;
  priceCents: number;
  currency: string;
}

export interface AdminOrder {
  id: number;
  userId: number;
  total: number;
  currency: string;
  status: string;
  address: string;
  createdAt: Date;
  items: Array<{
    id: number;
    orderId: number;
    productId: number;
    name: string;
    price: number;
    currency: string;
    quantity: number;
    image: string;
  }>;
  user: {
    id: number;
    username: string | null;
    name: string;
  };
}

export interface AdminUser {
  id: number;
  username: string | null;
  name: string;
  role: string;
}

export interface AdminCustomer {
  id: number;
  username: string | null;
  email: string | null;
  name: string;
  createdAt: Date;
  orderCount: number;
}

export interface AdminCustomerOrder {
  id: number;
  status: string;
  total: number;
  currency: string;
  createdAt: Date;
  items: Array<{
    productId: number;
    quantity: number;
    price: number;
    currency: string;
  }>;
}

export interface UserListResult {
  items: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminOrderSummary {
  orderCount: number;
  totalRevenue: number;
  processingCount: number;
  shippedCount: number;
  deliveredCount: number;
}

export interface OrderListResult {
  items: AdminOrder[];
  total: number;
  page: number;
  pageSize: number;
  summary: AdminOrderSummary;
}

export type ProductUpdate = AdminProductUpdate;

export type ProductImageUpdate = AdminProductImageUpdate;

export type ProductImageUploadRecord = ProductImageUploadIntent;
export type CreateProductImageUpload = ProductImageUploadCreate;

export interface ProductUpdateResult {
  product: AdminProduct;
  changes: Record<string, { before: unknown; after: unknown }>;
}

export interface ProductCreate {
  name: string;
  description: string;
  price: number;
  currency: string;
  category: string;
  image: string;
  stock: number;
  material?: string;
  warranty?: string;
  origin?: string;
  assembly?: string;
  colors?: string[];
}

export interface AdminOrderListCriteria {
  page: number;
  pageSize: number;
  status?: OrderStatus;
  search?: string;
  orderId?: number;
}
