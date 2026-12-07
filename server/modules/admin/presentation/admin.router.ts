import { Router, type RequestHandler } from "express";
import type { AdminService } from "../application/admin.service";
import { asyncHandler } from "../../../utils/asyncHandler";
import { getAuthenticatedUserId, requireAdmin } from "../../../middleware/auth";
import { adminLimiter } from "../../../middleware/rateLimiter";
import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminOrderStatusUpdateSchema,
  adminListQuerySchema,
  adminCustomerListQuerySchema,
  adminOrderListQuerySchema,
  idParamSchema,
} from "../../../../lib/api-zod/src";

export type AdminRouterService = AdminService;

export function createAdminRouter(
  service: AdminRouterService,
  authorize: RequestHandler = requireAdmin,
) {
  const router = Router();

  router.use(authorize, adminLimiter);

  router.get(
    "/stats",
    asyncHandler(async (_req, res) => {
      const stats = await service.getStats();
      res.json(stats);
    })
  );

  router.get(
    "/inventory",
    asyncHandler(async (_req, res) => {
      const inventory = await service.getInventory();
      res.json(inventory);
    })
  );

  router.get(
    "/inventory/low-stock",
    asyncHandler(async (_req, res) => {
      const lowStock = await service.getLowStock();
      res.json(lowStock);
    })
  );

  router.get(
    "/inventory/out-of-stock",
    asyncHandler(async (_req, res) => {
      const outOfStock = await service.getOutOfStock();
      res.json(outOfStock);
    })
  );

  router.get(
    "/users",
    asyncHandler(async (_req, res) => {
      const query = adminListQuerySchema.parse(_req.query);
      const users = await service.getUsers(query);
      res.json(users);
    })
  );

  router.get(
    "/customers",
    asyncHandler(async (req, res) => {
      const query = adminCustomerListQuerySchema.parse(req.query);
      const customers = await service.getCustomers(query);
      res.json(customers);
    })
  );

  router.get(
    "/customers/:id/orders",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const orders = await service.getCustomerOrders(id);
      res.json(orders);
    })
  );

  router.get(
    "/customers/:id",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const customer = await service.getCustomerById(id);
      res.json(customer);
    })
  );

  router.post(
    "/products",
    asyncHandler(async (req, res) => {
      const data = adminProductCreateSchema.parse(req.body);
      const product = await service.createProduct(data, {
        actorId: getAuthenticatedUserId(req),
        ...(typeof req.id === "string" ? { requestId: req.id } : {}),
      });
      res.status(201).json(product);
    })
  );

  router.patch(
    "/products/:id",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const data = adminProductUpdateSchema.parse(req.body);
      const product = await service.updateProduct(id, data, {
        actorId: getAuthenticatedUserId(req),
        ...(typeof req.id === "string" ? { requestId: req.id } : {}),
      });
      res.json(product);
    })
  );

  router.get(
    "/orders",
    asyncHandler(async (_req, res) => {
      const query = adminOrderListQuerySchema.parse(_req.query);
      const orders = await service.getAllOrders(query);
      res.json(orders);
    })
  );

  router.patch(
    "/orders/:id/status",
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const { status } = adminOrderStatusUpdateSchema.parse(req.body);
      const order = await service.updateOrderStatus(id, status, {
        actorId: getAuthenticatedUserId(req),
        ...(typeof req.id === "string" ? { requestId: req.id } : {}),
      });
      res.json(order);
    })
  );

  return router;
}
