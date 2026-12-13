import { Router, type RequestHandler } from "express";
import {
  siteSettingsAdminUpdateSchema,
  siteSettingsLocaleQuerySchema,
  type SiteSettingsStoredData,
} from "../../../../lib/api-zod/src";
import { requirePermission } from "../../../middleware/rbac";
import { getValidatedRequest, validateRequest } from "../../../middleware/validate-request";
import { UnauthorizedError } from "../../../utils/errors";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { SiteSettingsService } from "../application/site-settings.service";

type SiteSettingsAdminService = Pick<SiteSettingsService, "getAdmin" | "saveAdmin">;

export function createPublicSiteSettingsRouter(
  service: Pick<SiteSettingsService, "getPublic">,
) {
  const router = Router();

  router.get(
    "/",
    validateRequest("query", siteSettingsLocaleQuerySchema),
    asyncHandler(async (req, res) => {
      const { locale } = getValidatedRequest<{ locale?: "uz" | "ru" | "en" }>(res, "query");
      const settings = await service.getPublic(req.get("host"), locale);
      res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
      res.vary("Host");
      res.json(settings);
    }),
  );

  return router;
}

export function createAdminSiteSettingsRouter(
  service: SiteSettingsAdminService,
  authorizePermission: (permission: string) => RequestHandler = requirePermission,
) {
  const router = Router();
  const authorize = authorizePermission("store.settings.manage");

  router.get(
    "/site-settings",
    authorize,
    asyncHandler(async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      if (!req.user) throw new UnauthorizedError("Authenticated user context is missing");
      res.json(await service.getAdmin(req.get("host"), req.user.id));
    }),
  );

  router.put(
    "/site-settings",
    authorize,
    validateRequest("body", siteSettingsAdminUpdateSchema),
    asyncHandler(async (req, res) => {
      const input = getValidatedRequest<SiteSettingsStoredData>(res, "body");
      res.setHeader("Cache-Control", "no-store");
      if (!req.user) throw new UnauthorizedError("Authenticated user context is missing");
      res.json(await service.saveAdmin(req.get("host"), req.user.id, input));
    }),
  );

  return router;
}
