import { Router, type RequestHandler } from "express";
import type { Order } from "../domain/order.entity";
import type { OrderDetails, UserOrder } from "../domain/order.entity";
import { createOrderHeadersSchema, createOrderSchema, idParamSchema } from "../../../../lib/api-zod/src";
import { asyncHandler } from "../../../utils/asyncHandler";
import { getAuthenticatedUserId, requireAuth } from "../../../middleware/auth";
import { orderLimiter } from "../../../middleware/rateLimiter";
import type { CreateOrderDto } from "../application/orders.dto";

export interface OrdersRouterService {
  createOrder(userId: number, dto: CreateOrderDto, idempotencyKey: string): Promise<Order>;
  getByUser(userId: number): Promise<UserOrder[]>;
  getById(userId: number, orderId: number): Promise<OrderDetails>;
}

export interface OrdersRouterDependencies {
  service: OrdersRouterService;
  authenticate?: RequestHandler;
}

function toOrderResponse(order: Order) {
  return {
    id: order.id,
    userId: order.userId,
    total: order.total,
    status: order.status,
    address: order.address,
    createdAt: order.createdAt,
    items: order.items,
  };
}

export function createOrdersRouter({
  service,
  authenticate = requireAuth,
}: OrdersRouterDependencies) {
  const router = Router();
  router.use(authenticate);

  router.post(
    "/",
    orderLimiter,
    asyncHandler(async (req, res) => {
      const { "idempotency-key": idempotencyKey } = createOrderHeadersSchema.parse({
        "idempotency-key": req.get("Idempotency-Key"),
      });
      const dto = createOrderSchema.parse(req.body);
      const order = await service.createOrder(
        getAuthenticatedUserId(req),
        dto,
        idempotencyKey,
      );
      res.status(201).json(toOrderResponse(order));
    })
  );

  router.get(
    "/my",
    asyncHandler(async (req, res) => {
      const orders = await service.getByUser(getAuthenticatedUserId(req));
      res.json(orders);
    })
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const order = await service.getById(getAuthenticatedUserId(req), id);
      res.json(order);
    })
  );

  return router;
}
