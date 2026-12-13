import type { Server } from "node:http";
import type { Socket } from "node:net";
import { logger } from "./config/logger";

export const SHUTDOWN_GRACE_PERIOD_MS = 25_000;

export type ShutdownSignal = "SIGINT" | "SIGTERM";

interface GracefulShutdownOptions {
  server: Server;
  markNotReady: () => void;
  closeRateLimitStore: () => Promise<void>;
  closeSiteSettingsCache: () => Promise<void>;
  closeDatabase: () => Promise<void>;
  closeSessionStore: () => Promise<void>;
  shutdownTelemetry: () => Promise<void>;
  onFailure: () => void;
  gracePeriodMs?: number;
}

export function createGracefulShutdown({
  server,
  markNotReady,
  closeRateLimitStore,
  closeSiteSettingsCache,
  closeDatabase,
  closeSessionStore,
  shutdownTelemetry,
  onFailure,
  gracePeriodMs = SHUTDOWN_GRACE_PERIOD_MS,
}: GracefulShutdownOptions): (signal: ShutdownSignal) => Promise<void> {
  if (!Number.isFinite(gracePeriodMs) || gracePeriodMs < 0) {
    throw new RangeError("Shutdown grace period must be a non-negative number");
  }

  const sockets = new Set<Socket>();
  let draining = false;
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.on("request", (_request, response) => {
    const closeIdleConnectionsAfterResponse = () => {
      if (draining) {
        server.closeIdleConnections();
      }
    };
    response.once("finish", closeIdleConnectionsAfterResponse);
    response.once("close", closeIdleConnectionsAfterResponse);
  });

  let shutdownPromise: Promise<void> | undefined;

  function forceCloseConnections(): void {
    server.closeAllConnections();
    sockets.forEach((socket) => {
      socket.destroy();
    });
  }

  async function closeHttpServer(): Promise<void> {
    const closed = new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
    server.closeIdleConnections();

    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        closed.then(() => "closed" as const),
        new Promise<"timeout">((resolve) => {
          timeout = setTimeout(() => resolve("timeout"), gracePeriodMs);
        }),
      ]);

      if (result === "timeout") {
        logger.warn(
          { gracePeriodMs },
          "HTTP requests exceeded the shutdown grace period; closing remaining connections",
        );
        forceCloseConnections();
        await closed;
      }
    } finally {
      if (timeout) {
        clearTimeout(timeout);
      }
    }
  }

  async function runShutdown(signal: ShutdownSignal): Promise<void> {
    let failed = false;

    logger.info({ signal }, "Graceful shutdown started");

    try {
      await closeHttpServer();
    } catch (error) {
      failed = true;
      logger.error({ err: error }, "Failed to drain the HTTP server");
      try {
        forceCloseConnections();
      } catch (forceCloseError) {
        logger.error({ err: forceCloseError }, "Failed to force-close HTTP connections");
      }
    }

    for (const [resource, close] of [
      ["database", closeDatabase],
      ["session store", closeSessionStore],
      ["rate limit store", closeRateLimitStore],
      ["site settings cache", closeSiteSettingsCache],
      ["telemetry", shutdownTelemetry],
    ] as const) {
      try {
        await close();
      } catch (error) {
        failed = true;
        logger.error({ err: error, resource }, "Shutdown cleanup failed");
      }
    }

    if (failed) {
      onFailure();
      logger.error({ signal }, "Graceful shutdown completed with errors");
      return;
    }

    logger.info({ signal }, "Graceful shutdown completed");
  }

  return (signal) => {
    if (shutdownPromise) {
      logger.warn({ signal }, "Shutdown is already in progress; ignoring repeated signal");
      return shutdownPromise;
    }

    markNotReady();
    draining = true;
    shutdownPromise = runShutdown(signal);
    return shutdownPromise;
  };
}
