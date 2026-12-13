import { Router } from "express";
import {
  siteSettingsLocaleQuerySchema,
} from "../../../../lib/api-zod/src";
import { getValidatedRequest, validateRequest } from "../../../middleware/validate-request";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { SiteSettingsService } from "../application/site-settings.service";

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
