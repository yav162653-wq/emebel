import type { HealthRepository } from "../domain/health.repository";

type CheckStatus = "ok" | "error" | "skipped";

export interface ReadinessChecks {
  database: CheckStatus;
  sessionStore: CheckStatus;
  rateLimitStore: CheckStatus;
}

export interface ReadinessResult {
  status: "ready" | "not_ready";
  reason?: "shutting_down";
  checks: ReadinessChecks;
  timestamp: string;
}

export interface ReadinessFailureTypes {
  databaseErrorType?: string;
  sessionStoreErrorType?: string;
  rateLimitStoreErrorType?: string;
}

export interface HealthServiceDependencies {
  repository: HealthRepository;
  checkSessionStore: () => Promise<void>;
  checkRateLimitStore: () => Promise<void>;
  isShuttingDown: () => boolean;
  logReadinessFailure: (failureTypes: ReadinessFailureTypes) => void;
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

export function createHealthService({
  repository,
  checkSessionStore,
  checkRateLimitStore,
  isShuttingDown,
  logReadinessFailure,
}: HealthServiceDependencies) {
  return {
    async checkReadiness(): Promise<ReadinessResult> {
      if (isShuttingDown()) {
        return {
          status: "not_ready",
          reason: "shutting_down",
          checks: {
            database: "skipped",
            sessionStore: "skipped",
            rateLimitStore: "skipped",
          },
          timestamp: new Date().toISOString(),
        };
      }

      const [databaseResult, sessionStoreResult, rateLimitStoreResult] =
        await Promise.allSettled([
          repository.checkDatabase(),
          checkSessionStore(),
          checkRateLimitStore(),
        ]);
      const checks: ReadinessChecks = {
        database: databaseResult.status === "fulfilled" ? "ok" : "error",
        sessionStore: sessionStoreResult.status === "fulfilled" ? "ok" : "error",
        rateLimitStore: rateLimitStoreResult.status === "fulfilled" ? "ok" : "error",
      };
      const ready = Object.values(checks).every((status) => status === "ok");

      if (!ready) {
        logReadinessFailure({
          databaseErrorType: databaseResult.status === "rejected"
            ? errorType(databaseResult.reason)
            : undefined,
          sessionStoreErrorType: sessionStoreResult.status === "rejected"
            ? errorType(sessionStoreResult.reason)
            : undefined,
          rateLimitStoreErrorType: rateLimitStoreResult.status === "rejected"
            ? errorType(rateLimitStoreResult.reason)
            : undefined,
        });
      }

      return {
        status: ready ? "ready" : "not_ready",
        checks,
        timestamp: new Date().toISOString(),
      };
    },
  };
}
