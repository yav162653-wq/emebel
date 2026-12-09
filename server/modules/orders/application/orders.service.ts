import { createHash } from "node:crypto";
import { ConflictError, NotFoundError, ValidationError } from "../../../utils/errors";
import type { OrderRepository, OrderTransaction } from "../domain/order.repository";
import type { ProductCatalogRepository } from "../domain/product-catalog.repository";
import type { CreateOrderData, Order, OrderProductSnapshot } from "../domain/order.entity";
import type { CreateOrderDto, OrderRequestFingerprint } from "./orders.dto";

export type IdempotencyOrderFinder = (
  userId: number,
  idempotencyKey: string,
) => Promise<Order | null>;

export type OrderTransactionRunner = OrderRepository["runTransaction"];

export function createOrderRequestHash(request: OrderRequestFingerprint): string {
  const items = request.items
    .map(({ productId, quantity }) => ({ productId, quantity }))
    .sort((left, right) => left.productId - right.productId || left.quantity - right.quantity);

  return createHash("sha256")
    .update(JSON.stringify({ address: request.address, items }))
    .digest("hex");
}

function resolveIdempotentOrder(order: Order, requestHash: string): Order {
  if (order.idempotencyHash !== requestHash) {
    throw new ConflictError("Idempotency key was already used for a different order");
  }
  return order;
}

export function createOrderCreator(
  runTransaction: OrderTransactionRunner,
  findCommittedOrder: IdempotencyOrderFinder,
) {
  return async (
    userId: number,
    input: CreateOrderData,
    idempotencyKey: string,
    requestHash: string,
  ): Promise<Order> => {
    try {
      return await runTransaction(async (transaction) => {
        const existing = await transaction.findOrderByIdempotencyKey(userId, idempotencyKey);
        if (existing) return resolveIdempotentOrder(existing, requestHash);

        for (const item of input.items) {
          const reserved = await transaction.reserveStock(item.productId, item.quantity);
          if (!reserved) {
            throw new ValidationError(`Insufficient stock for "${item.name}"`);
          }
        }

        const order = await transaction.createOrder(userId, input, idempotencyKey, requestHash);
        await transaction.clearCart(userId);
        return order;
      });
    } catch (error) {
      const existing = await findCommittedOrder(userId, idempotencyKey);
      if (existing) return resolveIdempotentOrder(existing, requestHash);
      throw error;
    }
  };
}

export interface OrdersServiceDependencies {
  orders: OrderRepository;
  productCatalog: ProductCatalogRepository;
}

function buildOrderInput(
  dto: CreateOrderDto,
  products: OrderProductSnapshot[],
): CreateOrderData {
  const productIds = Array.from(new Set(dto.items.map((item) => item.productId)));
  if (products.length !== productIds.length) {
    throw new ValidationError("One or more products not found");
  }

  const productsById = new Map(products.map((product) => [product.id, product]));
  const currencies = new Set(products.map((product) => product.currency));
  if (currencies.size !== 1) {
    throw new ValidationError("Products with different currencies cannot be checked out together");
  }
  const currency = products[0]?.currency;
  if (!currency) throw new ValidationError("One or more products not found");
  const items = dto.items.map((item) => {
    const product = productsById.get(item.productId);
    if (!product) {
      throw new ValidationError("One or more products not found");
    }
    return {
      productId: product.id,
      name: product.name,
      price: product.price,
      currency: product.currency,
      quantity: item.quantity,
      image: product.image,
    };
  });

  let total = 0;
  for (const item of items) {
    const lineTotal = item.price * item.quantity;
    total += lineTotal;
    if (!Number.isSafeInteger(lineTotal) || !Number.isSafeInteger(total)) {
      throw new ValidationError("Order total exceeds the supported safe integer range");
    }
  }

  return {
    total,
    currency,
    address: dto.address,
    items,
  };
}

export function createOrdersService({ orders, productCatalog }: OrdersServiceDependencies) {
  const create = createOrderCreator(
    (operation) => orders.runTransaction(operation),
    (userId, idempotencyKey) => orders.findByIdempotencyKey(userId, idempotencyKey),
  );

  async function findByIdempotencyKey(
    userId: number,
    idempotencyKey: string,
    requestHash: string,
  ) {
    const order = await orders.findByIdempotencyKey(userId, idempotencyKey);
    return order ? resolveIdempotentOrder(order, requestHash) : null;
  }

  return {
    async createOrder(userId: number, dto: CreateOrderDto, idempotencyKey: string) {
      const requestHash = createOrderRequestHash(dto);
      const existingOrder = await findByIdempotencyKey(userId, idempotencyKey, requestHash);
      if (existingOrder) return existingOrder;

      const productIds = Array.from(new Set(dto.items.map((item) => item.productId)));
      const products = await productCatalog.findOrderProducts(productIds);
      const input = buildOrderInput(dto, products);
      return create(userId, input, idempotencyKey, requestHash);
    },
    create,
    findByIdempotencyKey,
    async getByUser(userId: number) {
      return orders.findByUserId(userId);
    },
    async getById(userId: number, orderId: number) {
      const order = await orders.findById(userId, orderId);
      if (!order) throw new NotFoundError("Order");
      return order;
    },
    async getAll() {
      return orders.findAll();
    },
  };
}

export type { OrderTransaction };
