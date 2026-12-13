import "dotenv/config";
import "./config/env"; // Validate env first — exits on invalid config
import "./config/telemetry";
import { createServer } from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { assertRuntimeDatabaseRole, closeDatabase } from "./db/client";
import { closeSessionStore } from "./config/session";
import {
  closeRateLimitStore,
  connectRateLimitStore,
} from "./config/rateLimitStore";
import { closeSiteSettingsCache } from "./modules/site-settings/infrastructure/valkey-site-settings-cache";
import { shutdownTelemetry } from "./config/telemetry";
import { createGracefulShutdown } from "./graceful-shutdown";
import { markShutdownStarted } from "./shutdown-state";
import { productMediaCleanupWorker } from "./modules/product-media/product-media.composition";

async function bootstrap() {
  await assertRuntimeDatabaseRole();
  await connectRateLimitStore();
  const app = createApp();
  const httpServer = createServer(app);
  const shutdown = createGracefulShutdown({
    server: httpServer,
    markNotReady: markShutdownStarted,
    closeRateLimitStore,
    closeSiteSettingsCache,
    closeDatabase,
    closeSessionStore,
    shutdownTelemetry,
    onFailure: () => {
      process.exitCode = 1;
    },
  });

  // ── Vite dev server or static production files ────────────────────────
  if (env.NODE_ENV === "production") {
    const { serveStatic } = await import("./static");
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ── Start listening ───────────────────────────────────────────────────
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      httpServer.off("error", onError);
      reject(error);
    };
    httpServer.once("error", onError);
    httpServer.listen({ port: env.PORT, host: "0.0.0.0" }, () => {
      httpServer.off("error", onError);
      logger.info(`🚀 Server running on port ${env.PORT} [${env.NODE_ENV}]`);
      resolve();
    });
  });

  const cleanupWorker = productMediaCleanupWorker;
  if (cleanupWorker) {
    const cleanup = () => {
      void cleanupWorker.runOnce().catch((error: unknown) => {
        logger.error(
          { errorCode: error instanceof Error ? error.name : "UNKNOWN_ERROR" },
          "Product image cleanup batch failed",
        );
      });
    };
    const cleanupTimer = setInterval(cleanup, 60_000);
    cleanupTimer.unref();
    httpServer.once("close", () => clearInterval(cleanupTimer));
    cleanup();
  }

  // ── Graceful shutdown ─────────────────────────────────────────────────
  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  process.on("SIGINT",  () => { void shutdown("SIGINT"); });

  process.on("unhandledRejection", (reason) => {
    logger.error({ reason: String(reason) }, "Unhandled rejection");
  });

  process.on("uncaughtException", (err) => {
    logger.error({ message: err.message, stack: err.stack }, "Uncaught exception");
    process.exit(1);
  });
}

bootstrap().catch((err) => {
  console.error("Fatal bootstrap error:", err);
  process.exit(1);
});
