import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { pingRateLimitStore } from "../../config/rateLimitStore";
import { pingSessionStore } from "../../config/session";
import { isShutdownStarted } from "../../shutdown-state";
import { createHealthService } from "./application/health.service";
import { PrismaHealthRepository } from "./infrastructure/prisma-health.repository";
import { createHealthRouter } from "./presentation/health.router";

const healthService = createHealthService({
  repository: new PrismaHealthRepository(),
  checkSessionStore: pingSessionStore,
  checkRateLimitStore: pingRateLimitStore,
  isShuttingDown: isShutdownStarted,
  logReadinessFailure: (failureTypes) => {
    logger.error(failureTypes, "Readiness check failed");
  },
});

export const healthRouter = createHealthRouter({
  service: healthService,
  environment: env.NODE_ENV,
});

export default healthRouter;
