import type {
  AdminOrder,
  CreateOrderData,
  Order,
  OrderDetails,
  UserOrder,
} from "./order.entity";

export interface OrderTransaction {
  findOrderByIdempotencyKey(userId: number, idempotencyKey: string): Promise<Order | null>;
  reserveStock(productId: number, quantity: number): Promise<boolean>;
  createOrder(
    userId: number,
    input: CreateOrderData,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<Order>;
  clearCart(userId: number): Promise<void>;
}

export interface OrderRepository {
  runTransaction<T>(operation: (transaction: OrderTransaction) => Promise<T>): Promise<T>;
  findByIdempotencyKey(userId: number, idempotencyKey: string): Promise<Order | null>;
  findByUserId(userId: number): Promise<UserOrder[]>;
  findById(userId: number, orderId: number): Promise<OrderDetails | null>;
  findAll(): Promise<AdminOrder[]>;
}
