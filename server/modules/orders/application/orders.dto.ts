import type { z } from "zod";
import { createOrderSchema } from "../../../../lib/api-zod/src";
import type { CreateOrderData, Order } from "../domain/order.entity";

export type CreateOrderDto = z.infer<typeof createOrderSchema>;
export type CreateOrderInput = CreateOrderData;
export type OrderWithItems = Order;

export type OrderRequestFingerprint = Pick<CreateOrderDto, "address" | "items">;
