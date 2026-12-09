export type OrderStatus = string;

export interface OrderItem {
  id: number;
  orderId: number;
  productId: number;
  name: string;
  price: number;
  currency: string;
  quantity: number;
  image: string;
}

export interface Order {
  id: number;
  userId: number;
  total: number;
  currency: string;
  status: OrderStatus;
  address: string;
  createdAt: Date;
  idempotencyKey: string | null;
  idempotencyHash: string | null;
  items: OrderItem[];
}

export interface OrderProductSnapshot {
  id: number;
  name: string;
  price: number;
  currency: string;
  image: string;
  stock: number;
}

export interface CreateOrderData {
  total: number;
  currency: string;
  address: string;
  items: Array<{
    productId: number;
    name: string;
    price: number;
    currency: string;
    quantity: number;
    image: string;
  }>;
}

export interface UserOrderItem {
  id: number;
  name: string;
  price: number;
  currency: string;
  quantity: number;
  image: string;
}

export interface UserOrder {
  id: number;
  userId: number;
  total: number;
  currency: string;
  status: OrderStatus;
  address: string;
  createdAt: Date;
  items: UserOrderItem[];
}

export interface OrderDetails extends Omit<UserOrder, "items"> {
  items: OrderItem[];
}

export type AdminOrder = Omit<Order, "idempotencyKey" | "idempotencyHash"> & {
  user: {
    id: number;
    username: string | null;
    name: string;
  };
};
