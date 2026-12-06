import { Router, type RequestHandler } from "express";
import {
  cartAddSchema,
  cartUpdateSchema,
  idParamSchema,
} from "../../../../lib/api-zod/src";
import { getAuthenticatedUserId, requireAuth } from "../../../middleware/auth";
import { apiLimiter } from "../../../middleware/rateLimiter";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { CartItem, CartItemWithProduct } from "../domain/cart.entity";
import type { AddCartItemDto } from "../application/cart.dto";

export interface CartRouterService {
  getByUser(userId: number): Promise<CartItemWithProduct[]>;
  add(userId: number, dto: AddCartItemDto): Promise<CartItem>;
  updateQuantity(userId: number, id: number, quantity: number): Promise<CartItem | null>;
  remove(userId: number, id: number): Promise<void>;
  clear(userId: number): Promise<void>;
}

export function createCartRouter(
  service: CartRouterService,
  authenticate: RequestHandler = requireAuth,
) {
  const router = Router();

  router.use(authenticate);

  router.get(
    "/",
    apiLimiter,
    asyncHandler(async (req, res) => {
      const items = await service.getByUser(getAuthenticatedUserId(req));
      res.json(items);
    }),
  );

  router.post(
    "/",
    apiLimiter,
    asyncHandler(async (req, res) => {
      const dto = cartAddSchema.parse(req.body);
      const item = await service.add(getAuthenticatedUserId(req), dto);
      res.json(item);
    }),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const { quantity } = cartUpdateSchema.parse(req.body);
      const item = await service.updateQuantity(
        getAuthenticatedUserId(req),
        id,
        quantity,
      );
      if (item === null) return res.sendStatus(204);
      res.json(item);
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      await service.remove(getAuthenticatedUserId(req), id);
      res.sendStatus(204);
    }),
  );

  router.delete(
    "/",
    asyncHandler(async (req, res) => {
      await service.clear(getAuthenticatedUserId(req));
      res.sendStatus(204);
    }),
  );

  return router;
}
