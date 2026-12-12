import { Router, type RequestHandler } from "express";
import {
  sitePageIdParamSchema,
  sitePageLocaleQuerySchema,
  sitePageSlugParamSchema,
  sitePageUpsertSchema,
} from "../../../../lib/api-zod/src";
import { adminLimiter } from "../../../middleware/rateLimiter";
import { requirePermission } from "../../../middleware/rbac";
import { getValidatedRequest, validateRequest } from "../../../middleware/validate-request";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { SiteContentService } from "../application/site-content.service";

export function createPublicSitePagesRouter(service: SiteContentService) {
  const router = Router();

  router.get(
    "/:slug",
    validateRequest("params", sitePageSlugParamSchema),
    validateRequest("query", sitePageLocaleQuerySchema),
    asyncHandler(async (_req, res) => {
      const { slug } = getValidatedRequest<{ slug: string }>(res, "params");
      const { locale } = getValidatedRequest<{ locale: "uz" | "ru" | "en" }>(res, "query");
      res.setHeader("Cache-Control", "no-store");
      res.json(await service.getPublishedPage(slug, locale));
    }),
  );

  return router;
}

export function createAdminSitePagesRouter(
  service: SiteContentService,
  authorizePermission: (permission: string) => RequestHandler = requirePermission,
) {
  const router = Router();
  router.use(adminLimiter);
  const authorize = authorizePermission("store.settings.manage");

  router.get(
    "/pages",
    authorize,
    asyncHandler(async (_req, res) => {
      res.json(await service.listPages());
    }),
  );

  router.post(
    "/pages",
    authorize,
    asyncHandler(async (req, res) => {
      const input = sitePageUpsertSchema.parse(req.body);
      res.status(201).json(await service.createPage(input));
    }),
  );

  router.put(
    "/pages/:id",
    authorize,
    asyncHandler(async (req, res) => {
      const { id } = sitePageIdParamSchema.parse(req.params);
      const input = sitePageUpsertSchema.parse(req.body);
      res.json(await service.updatePage(id, input));
    }),
  );

  router.delete(
    "/pages/:id",
    authorize,
    asyncHandler(async (req, res) => {
      const { id } = sitePageIdParamSchema.parse(req.params);
      await service.deletePage(id);
      res.sendStatus(204);
    }),
  );

  return router;
}
