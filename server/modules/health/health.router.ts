import { Router } from "express";
import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { pingSessionStore } from "../../config/session";
import { pingRateLimitStore } from "../../config/rateLimitStore";
import { db } from "../../db/client";
import { isShutdownStarted } from "../../shutdown-state";

type HealthChecks = {
  checkDatabase: () => Promise<void>;
  checkSessionStore: () => Promise<void>;
  checkRateLimitStore: () => Promise<void>;
  environment: string;
  isShuttingDown?: () => boolean;
};

const defaultChecks: HealthChecks = {
  async checkDatabase() {
    await db.$queryRaw`SELECT 1`;
  },
  checkSessionStore: pingSessionStore,
  checkRateLimitStore: pingRateLimitStore,
  environment: env.NODE_ENV,
  isShuttingDown: isShutdownStarted,
};

export function createHealthRouter(checks: HealthChecks = defaultChecks) {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      env: checks.environment,
      timestamp: new Date().toISOString(),
    });
  });

  router.get("/ready", async (_req, res) => {
    if (checks.isShuttingDown?.()) {
      return res.status(503).json({
        status: "not_ready",
        reason: "shutting_down",
        checks: {
          database: "skipped",
          sessionStore: "skipped",
          rateLimitStore: "skipped",
        },
        timestamp: new Date().toISOString(),
      });
    }

    const [databaseResult, sessionStoreResult, rateLimitStoreResult] = await Promise.allSettled([
      checks.checkDatabase(),
      checks.checkSessionStore(),
      checks.checkRateLimitStore(),
    ]);
    const results = {
      database: databaseResult.status === "fulfilled" ? "ok" as const : "error" as const,
      sessionStore: sessionStoreResult.status === "fulfilled" ? "ok" as const : "error" as const,
      rateLimitStore: rateLimitStoreResult.status === "fulfilled" ? "ok" as const : "error" as const,
    };
    const ready = results.database === "ok"
      && results.sessionStore === "ok"
      && results.rateLimitStore === "ok";

    if (!ready) {
      logger.error({
        databaseErrorType: databaseResult.status === "rejected"
          ? errorType(databaseResult.reason)
          : undefined,
        sessionStoreErrorType: sessionStoreResult.status === "rejected"
          ? errorType(sessionStoreResult.reason)
          : undefined,
        rateLimitStoreErrorType: rateLimitStoreResult.status === "rejected"
          ? errorType(rateLimitStoreResult.reason)
          : undefined,
      }, "Readiness check failed");
    }

    res.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "not_ready",
      checks: results,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

export const healthRouter = createHealthRouter();
