import type { z } from "zod";
import {
  createOrderHeadersSchema,
  createOrderSchema,
  orderItemResponseSchema,
  orderListEntryResponseSchema,
  orderListResponseSchema,
  orderResponseSchema,
} from "../../../../lib/api-zod/src";
import type { CreateOrderData, Order } from "../domain/order.entity";

export type CreateOrderDto = z.infer<typeof createOrderSchema>;
export type CreateOrderHeadersDto = z.infer<typeof createOrderHeadersSchema>;
export type CreateOrderInput = CreateOrderData;
export type OrderWithItems = Order;
export type OrderItemResponseDto = z.infer<typeof orderItemResponseSchema>;
export type OrderResponseDto = z.infer<typeof orderResponseSchema>;
export type OrderListEntryResponseDto = z.infer<typeof orderListEntryResponseSchema>;
export type OrderListResponseDto = z.infer<typeof orderListResponseSchema>;

export type OrderRequestFingerprint = Pick<CreateOrderDto, "address" | "items">;
