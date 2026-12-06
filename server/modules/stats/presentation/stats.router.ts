import { Router } from "express";
import type { StatsService } from "../application/stats.service";
import { asyncHandler } from "../../../utils/asyncHandler";

export function createStatsRouter(service: StatsService) {
  const router = Router();

  router.get(
    "/",
    asyncHandler(async (_req, res) => {
      const stats = await service.getPublic();
      res.json(stats);
    }),
  );

  return router;
}
