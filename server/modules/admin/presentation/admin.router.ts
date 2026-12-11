import { Router, type RequestHandler } from "express";
import type { AdminService } from "../application/admin.service";
import { asyncHandler } from "../../../utils/asyncHandler";
import { getAuthenticatedUserId } from "../../../middleware/auth";
import { adminLimiter } from "../../../middleware/rateLimiter";
import { requirePermission } from "../../../middleware/rbac";
import { getValidatedRequest, validateRequest } from "../../../middleware/validate-request";
import {
  adminProductCreateSchema,
  adminProductImageUploadSchema,
  adminProductUpdateSchema,
  adminOrderStatusUpdateSchema,
  adminListQuerySchema,
  adminCustomerListQuerySchema,
  adminOrderListQuerySchema,
  idParamSchema,
  adminStaffCreateSchema,
  adminRoleUpdateSchema,
  staffIdParamSchema,
  type AdminRole,
  type AdminStaffCreate,
} from "../../../../lib/api-zod/src";

export type AdminRouterService = AdminService;
export type AdminPermissionGuard = (permission: string) => RequestHandler;

export function createAdminRouter(
  service: AdminRouterService,
  authorizePermission: AdminPermissionGuard = requirePermission,
) {
  const router = Router();

  router.use(adminLimiter);

  router.get(
    "/stats",
    authorizePermission("stats.read"),
    asyncHandler(async (_req, res) => {
      const stats = await service.getStats();
      res.json(stats);
    })
  );

  router.get(
    "/inventory",
    authorizePermission("inventory.read"),
    asyncHandler(async (_req, res) => {
      const inventory = await service.getInventory();
      res.json(inventory);
    })
  );

  router.get(
    "/inventory/low-stock",
    authorizePermission("inventory.read"),
    asyncHandler(async (_req, res) => {
      const lowStock = await service.getLowStock();
      res.json(lowStock);
    })
  );

  router.get(
    "/inventory/out-of-stock",
    authorizePermission("inventory.read"),
    asyncHandler(async (_req, res) => {
      const outOfStock = await service.getOutOfStock();
      res.json(outOfStock);
    })
  );

  router.get(
    "/users",
    authorizePermission("staff.manage"),
    asyncHandler(async (_req, res) => {
      const query = adminListQuerySchema.parse(_req.query);
      const users = await service.getUsers(query);
      res.json(users);
    })
  );

  router.get(
    "/customers",
    authorizePermission("customer.read"),
    asyncHandler(async (req, res) => {
      const query = adminCustomerListQuerySchema.parse(req.query);
      const customers = await service.getCustomers(query);
      res.json(customers);
    })
  );

  router.get(
    "/customers/:id/orders",
    authorizePermission("customer.read"),
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const orders = await service.getCustomerOrders(id);
      res.json(orders);
    })
  );

  router.get(
    "/customers/:id",
    authorizePermission("customer.read"),
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const customer = await service.getCustomerById(id);
      res.json(customer);
    })
  );

  router.post(
    "/products",
    authorizePermission("product.write"),
    asyncHandler(async (req, res) => {
      const data = adminProductCreateSchema.parse(req.body);
      const product = await service.createProduct(data, {
        actorId: getAuthenticatedUserId(req),
        ...(typeof req.id === "string" ? { requestId: req.id } : {}),
      });
      res.status(201).json(product);
    })
  );

  router.post(
    "/products/:id/images/uploads",
    authorizePermission("product.write"),
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      const data = adminProductImageUploadSchema.parse(req.body);
      const upload = await service.createProductImageUpload(id, data, {
        actorId: getAuthenticatedUserId(req),
        ...(typeof req.id === "string" ? { requestId: req.id } : {}),
      });
      res.status(201).json(upload);
    }),
  );

  router.patch(
    "/products/:id",
    authorizePermission("product.write"),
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

  router.delete(
    "/products/:id",
    authorizePermission("product.write"),
    asyncHandler(async (req, res) => {
      const id = idParamSchema.parse(req.params.id);
      await service.archiveProduct(id, {
        actorId: getAuthenticatedUserId(req),
        ...(typeof req.id === "string" ? { requestId: req.id } : {}),
      });
      res.sendStatus(204);
    })
  );

  router.get(
    "/orders",
    authorizePermission("order.read"),
    asyncHandler(async (_req, res) => {
      const query = adminOrderListQuerySchema.parse(_req.query);
      const orders = await service.getAllOrders(query);
      res.json(orders);
    })
  );

  router.patch(
    "/orders/:id/status",
    authorizePermission("order.update_status"),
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

  router.get(
    "/staff",
    authorizePermission("staff.manage"),
    asyncHandler(async (_req, res) => {
      res.json(await service.getStaff());
    }),
  );

  router.post(
    "/staff",
    authorizePermission("staff.manage"),
    authorizePermission("role.manage"),
    validateRequest("body", adminStaffCreateSchema),
    asyncHandler(async (req, res) => {
      const input = getValidatedRequest<AdminStaffCreate>(res, "body");
      const staff = await service.createStaff(input, {
        actorId: getAuthenticatedUserId(req),
        ...(req.ip ? { ip: req.ip } : {}),
      });
      res.status(201).json(staff);
    }),
  );

  router.patch(
    "/staff/:id/role",
    authorizePermission("staff.manage"),
    authorizePermission("role.manage"),
    validateRequest("params", staffIdParamSchema),
    validateRequest("body", adminRoleUpdateSchema),
    asyncHandler(async (req, res) => {
      const { id } = getValidatedRequest<{ id: number }>(res, "params");
      const { role } = getValidatedRequest<{ role: AdminRole }>(res, "body");
      const staff = await service.updateStaffRole(id, role, {
        actorId: getAuthenticatedUserId(req),
        ...(req.ip ? { ip: req.ip } : {}),
      });
      res.json(staff);
    }),
  );

  router.delete(
    "/staff/:id",
    authorizePermission("staff.manage"),
    validateRequest("params", staffIdParamSchema),
    asyncHandler(async (req, res) => {
      const { id } = getValidatedRequest<{ id: number }>(res, "params");
      await service.deactivateStaff(id, {
        actorId: getAuthenticatedUserId(req),
        ...(req.ip ? { ip: req.ip } : {}),
      });
      res.sendStatus(204);
    }),
  );

  return router;
}
