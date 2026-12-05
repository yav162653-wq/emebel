import "dotenv/config";
import "./config/env"; // Validate env first — exits on invalid config
import "./config/telemetry";
import { createServer } from "http";
import { createApp } from "./app";
import { env } from "./config/env";
import { logger } from "./config/logger";
import { assertRuntimeDatabaseRole, db } from "./db/client";
import { initializeInitialAdmin } from "./db/initial-admin";
import { closeSessionStore } from "./config/session";
import { shutdownTelemetry } from "./config/telemetry";
import { PrismaIdentityRepository } from "./modules/identity/infrastructure/prisma-identity.repository";
import { BcryptPasswordHasher } from "./modules/identity/infrastructure/bcrypt-password.hasher";

async function bootstrap() {
  await assertRuntimeDatabaseRole();
  const { INITIAL_ADMIN_USERNAME, INITIAL_ADMIN_PASSWORD, INITIAL_ADMIN_NAME } = env;
  if (INITIAL_ADMIN_USERNAME && INITIAL_ADMIN_PASSWORD && INITIAL_ADMIN_NAME) {
    const identityRepository = new PrismaIdentityRepository();
    const result = await initializeInitialAdmin(
      {
        username: INITIAL_ADMIN_USERNAME,
        password: INITIAL_ADMIN_PASSWORD,
        name: INITIAL_ADMIN_NAME,
      },
      {
        findUserByUsername: (username) => identityRepository.findUserByUsername(username),
        findIdentity: (provider, providerId) =>
          identityRepository.findIdentity(provider, providerId),
        createLocalAccount: (input) => identityRepository.createLocalAccount(input),
        async demoteOtherAdmins(ownerUsername) {
          const admins = await db.user.findMany({
            where: { role: "admin" },
            select: { id: true, username: true },
          });
          const otherAdminIds = admins
            .filter((admin) => admin.username !== ownerUsername)
            .map((admin) => admin.id);
          if (otherAdminIds.length === 0) return 0;

          const result = await db.user.updateMany({
            where: { id: { in: otherAdminIds }, role: "admin" },
            data: { role: "user" },
          });
          return result.count;
        },
      },
      new BcryptPasswordHasher(),
    );
    logger.info(
      { created: result.created, demotedAdminCount: result.demoted },
      "Initial owner admin bootstrap completed",
    );
  }

  const app = createApp();
  const httpServer = createServer(app);

  // ── Vite dev server or static production files ────────────────────────
  if (env.NODE_ENV === "production") {
    const { serveStatic } = await import("./static");
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ── Start listening ───────────────────────────────────────────────────
  httpServer.listen({ port: env.PORT, host: "0.0.0.0" }, () => {
    logger.info(`🚀 Server running on port ${env.PORT} [${env.NODE_ENV}]`);
  });

  // ── Graceful shutdown ─────────────────────────────────────────────────
  const shutdown = async (signal: string) => {
    logger.info(`${signal} received — shutting down gracefully`);
    await db.$disconnect();
    await closeSessionStore();
    await shutdownTelemetry();
    httpServer.close(() => {
      logger.info("HTTP server closed");
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT",  () => shutdown("SIGINT"));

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
