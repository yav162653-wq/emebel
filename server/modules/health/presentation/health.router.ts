import { Router } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import type { ReadinessResult } from "../application/health.service";

export interface HealthRouterService {
  checkReadiness(): Promise<ReadinessResult>;
}

export interface HealthRouterDependencies {
  service: HealthRouterService;
  environment: string;
}

export function createHealthRouter({
  service,
  environment,
}: HealthRouterDependencies) {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      env: environment,
      timestamp: new Date().toISOString(),
    });
  });

  router.get(
    "/ready",
    asyncHandler(async (_req, res) => {
      const readiness = await service.checkReadiness();
      res.status(readiness.status === "ready" ? 200 : 503).json(readiness);
    }),
  );

  return router;
}
