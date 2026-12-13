import { Router, type RequestHandler } from "express";
import { DomainError } from "../../../../packages/kernel/src";
import {
  storeSettingsUpdateSchema,
} from "../../../../lib/api-zod/src";
import { requirePermission } from "../../../middleware/rbac";
import { asyncHandler } from "../../../utils/asyncHandler";
import { AppError } from "../../../utils/errors";
import type { StoreSettingsService } from "../application/store-settings.service";

type StoreSettingsReadService = Pick<StoreSettingsService, "getPublic">;
type StoreSettingsAdminService = Pick<StoreSettingsService, "getAdmin" | "save" | "completeSetup">;

function mapSetupError(error: unknown): unknown {
  if (error instanceof DomainError && error.code === "STORE_SETUP_INCOMPLETE") {
    return new AppError(error.message, 400, error.code);
  }
  return error;
}

export function createPublicStoreSettingsRouter(service: StoreSettingsReadService) {
  const router = Router();

  router.get(
    "/settings",
    asyncHandler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Deprecated", "use /api/site-settings");
      res.json(await service.getPublic());
    }),
  );

  return router;
}

export function createAdminStoreSettingsRouter(
  service: StoreSettingsAdminService,
  authorize: (permission: string) => RequestHandler = requirePermission,
) {
  const router = Router();
  const requireStoreSettingsPermission = authorize("store.settings.manage");

  router.get(
    "/settings",
    requireStoreSettingsPermission,
    asyncHandler(async (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.getAdmin());
    }),
  );

  router.put(
    "/settings",
    requireStoreSettingsPermission,
    asyncHandler(async (req, res, next) => {
      try {
        const input = storeSettingsUpdateSchema.parse(req.body);
        res.setHeader("Cache-Control", "no-store");
        res.json(await service.save(input));
      } catch (error) {
        next(mapSetupError(error));
      }
    }),
  );

  router.post(
    "/settings/complete",
    requireStoreSettingsPermission,
    asyncHandler(async (_req, res, next) => {
      try {
        res.setHeader("Cache-Control", "no-store");
        res.json(await service.completeSetup());
      } catch (error) {
        next(mapSetupError(error));
      }
    }),
  );

  return router;
}
