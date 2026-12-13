import express from "express";
import helmet from "helmet";
import cors from "cors";
import session from "express-session";

import { env } from "./config/env";
import {
  createCspDirectives,
  createS3BucketOrigin,
} from "./config/contentSecurityPolicy";
import { createHttpRequestLogger } from "./config/logger";
import { applicationMetrics } from "./config/metrics";
import { sessionStore } from "./config/session";
import { SESSION_IDLE_TIMEOUT_MS } from "./config/session-policy";
import { createShutdownGuard } from "./middleware/shutdown-guard";
import { requestIdMiddleware } from "./middleware/requestId";
import { authContextMiddleware } from "./middleware/authContext";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { globalLimiter } from "./middleware/rateLimiter";
import { csrfMiddleware, csrfTokenHandler } from "./middleware/csrf";
import { originValidationMiddleware } from "./middleware/origin-validation";
import { sessionLifetimeMiddleware } from "./middleware/session-lifetime";
import { ForbiddenError } from "./utils/errors";
import { isShutdownStarted } from "./shutdown-state";

import {
  createIdentityLinkRouter,
  createIdentityRouter,
} from "./modules/identity/presentation/identity.router";
import { createIdentityRecoveryRouter } from "./modules/identity/presentation/identity-recovery.router";
import {
  createAdminStoreSettingsRouter,
  createPublicStoreSettingsRouter,
} from "./modules/store-settings/presentation/store-settings.router";
import { storeSettingsService } from "./modules/store-settings/composition";
import { healthRouter } from "./modules/health/health.composition";
import { metricsRouter } from "./modules/metrics/metrics.composition";
import { productMediaReadRouter } from "./modules/product-media/product-media.composition";
import {
  adminSitePagesRouter,
  publicSitePagesRouter,
} from "./modules/site-content/site-content.composition";
import {
  adminSiteSettingsRouter,
  publicSiteSettingsRouter,
} from "./modules/site-settings/site-settings.composition";
import {
  externalAuthService,
  identitySessionService,
  identityAppOrigin,
  identityRecoveryService,
  identityService,
  otpService,
} from "./modules/identity/composition";
import productsRouter   from "./modules/products/products.composition";
import cartRouter       from "./modules/cart/cart.composition";
import adminRouter      from "./modules/admin/admin.composition";
import ordersRouter from "./modules/orders/orders.composition";
import reviewsRouter    from "./modules/reviews/reviews.composition";
import statsRouter      from "./modules/stats/stats.composition";
import newsletterRouter from "./modules/newsletter/newsletter.composition";
import wishlistRouter   from "./modules/wishlist/wishlist.composition";
import shopifyRouter    from "./modules/shopify/shopify.composition";
import rbacRouter from "./modules/rbac/presentation/rbac.composition";

const isProd = env.NODE_ENV === "production";
const productMediaUploadOrigins =
  env.PRODUCT_MEDIA_BUCKET && env.AWS_REGION
    ? [createS3BucketOrigin(env.PRODUCT_MEDIA_BUCKET, env.AWS_REGION)]
    : [];

export function createApp() {
  const app = express();

  // ── Proxy configuration ───────────────────────────────────────────────
  app.set("trust proxy", isProd ? 1 : false);
  app.disable("x-powered-by");

  // ── Request ID (must come first) ──────────────────────────────────────
  app.use(requestIdMiddleware);
  app.use(applicationMetrics.middleware);

  // ── Security headers ──────────────────────────────────────────────────
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        directives: createCspDirectives(
          isProd,
          [
            ...env.IMAGE_CDN_ORIGINS,
            ...(env.PRODUCT_MEDIA_BASE_URL ? [new URL(env.PRODUCT_MEDIA_BASE_URL).origin] : []),
            ...(env.PRODUCT_MEDIA_S3_IMG_ALLOWED ? productMediaUploadOrigins : []),
          ],
          productMediaUploadOrigins,
        ),
      },
    })
  );

  const allowedOrigins = new Set(
    (env.APP_ORIGIN ?? "")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean)
  );

  app.use(
    cors({
      origin: isProd
        ? (origin, callback) => {
            if (!origin || allowedOrigins.has(origin)) {
              callback(null, true);
            } else {
              callback(new ForbiddenError("CORS origin not allowed"));
            }
          }
        : true,
      credentials: true,
    })
  );

  // ── Body Parsing ──────────────────────────────────────────────────────
  app.use(express.json({ limit: "64kb" }));
  app.use(express.urlencoded({ extended: false, limit: "10kb" }));

  // Liveness/readiness must remain reachable when the session store is down.
  app.use("/api", healthRouter);
  app.use(createShutdownGuard(isShutdownStarted));
  app.use("/api", metricsRouter);

  // ── Session ───────────────────────────────────────────────────────────
  app.use(
    session({
      secret:           env.SESSION_SECRET,
      resave:           false,
      saveUninitialized: false,
      rolling:          true,
      cookie: {
        maxAge:   SESSION_IDLE_TIMEOUT_MS,
        httpOnly: true,
        secure:   isProd,
        sameSite: "lax",
      },
      store: sessionStore,
    })
  );

  app.use(sessionLifetimeMiddleware);

  // ── Auth context (populate res.locals.userId) ─────────────────────────
  app.use(authContextMiddleware);

  // ── HTTP request logging ──────────────────────────────────────────────
  app.use(createHttpRequestLogger());

  // ── Rate Limiting ─────────────────────────────────────────────────────
  app.use("/api", globalLimiter);

  // ── CSRF Protection ───────────────────────────────────────────────────
  app.use("/api", originValidationMiddleware(allowedOrigins));
  app.use("/api", csrfMiddleware);
  app.get("/api/csrf-token", csrfTokenHandler);

  // ── API Routes ────────────────────────────────────────────────────────
  app.use("/api/product-media", productMediaReadRouter);
  app.use("/api/site-settings", publicSiteSettingsRouter);
  app.use("/api/store", createPublicStoreSettingsRouter(storeSettingsService));
  app.use("/api/pages", publicSitePagesRouter);
  app.use(
    "/api/auth",
    createIdentityRouter({
      externalAuthService,
      identitySessionService,
      identityAppOrigin,
      identityService,
      otpService,
    }),
  );
  app.use("/api/identity", createIdentityLinkRouter({ identityService, otpService }));
  app.use("/api/admin", createAdminStoreSettingsRouter(storeSettingsService));
  app.use("/api/admin", adminSiteSettingsRouter);
  app.use("/api/admin", adminSitePagesRouter);
  app.use(
    "/api/identity/recovery",
    createIdentityRecoveryRouter(identityRecoveryService),
  );
  app.use("/api/products",   productsRouter);
  app.use("/api/cart",       cartRouter);
  app.use("/api/admin",      adminRouter);
  app.use("/api/rbac",       rbacRouter);
  app.use("/api/orders",     ordersRouter);
  app.use("/api/reviews",    reviewsRouter);
  app.use("/api/stats",      statsRouter);
  app.use("/api/newsletter", newsletterRouter);
  app.use("/api/wishlist",   wishlistRouter);
  app.use("/api/shopify",    shopifyRouter);

  // ── 404 + error handlers ──────────────────────────────────────────────
  app.use("/api", notFoundHandler);
  app.use(errorHandler);

  return app;
}
