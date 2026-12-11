import { z } from "zod";

const isTestRun = process.env.NODE_ENV === "test"
  || process.env.npm_lifecycle_event === "test";
const optionalString = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().min(1).optional(),
);
const optionalUrl = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().url().optional(),
);
const optionalImageCdnOrigins = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().optional(),
).transform((value, ctx) => {
  if (value === undefined) return [];

  const origins: string[] = [];
  for (const rawOrigin of value.split(",")) {
    const candidate = rawOrigin.trim();
    if (!candidate || candidate.includes("*") || candidate.includes("\\")
      || candidate.includes("@") || candidate.includes("?") || candidate.includes("#")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "IMAGE_CDN_ORIGINS must contain only HTTPS origins without wildcards, credentials, paths, queries, or fragments",
      });
      continue;
    }

    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "IMAGE_CDN_ORIGINS must contain only valid HTTPS origins",
      });
      continue;
    }

    if (url.protocol !== "https:" || !url.hostname || url.username || url.password || url.pathname !== "/") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "IMAGE_CDN_ORIGINS must contain only HTTPS origins without wildcards, credentials, paths, queries, or fragments",
      });
      continue;
    }

    origins.push(url.origin);
  }

  return Array.from(new Set(origins));
});

export const envSchema = z.object({
  NODE_ENV:       z.enum(["development", "production", "test"]).default("development"),
  PORT:           z.coerce.number().default(5000),
  DATABASE_URL:   z.string().min(1, "DATABASE_URL is required").default(
    isTestRun ? "postgresql://localhost/emebel_test" : undefined as never,
  ),
  SESSION_SECRET: z.string().min(16, "SESSION_SECRET must be at least 16 characters").default(
    isTestRun ? "test-session-secret-at-least-16" : undefined as never,
  ),
  SESSION_IDLE_TIMEOUT_SECONDS: z.coerce.number().int().min(60).max(86400).default(1800),
  SESSION_ABSOLUTE_TIMEOUT_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  SESSION_MAX_CONCURRENT: z.coerce.number().int().min(1).max(50).default(5),
  SESSION_TOUCH_INTERVAL_SECONDS: z.coerce.number().int().min(1).max(300).default(60),
  FEATURE_OTP_LOGIN: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  FEATURE_TELEGRAM_OTP: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  FEATURE_IDENTITY_RECOVERY: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  FEATURE_GOOGLE_LOGIN: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  FEATURE_TELEGRAM_LOGIN: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  PRODUCT_CURRENCY_ENABLED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  APP_ORIGIN:     z.string().optional(),
  IMAGE_CDN_ORIGINS: optionalImageCdnOrigins,
  AWS_REGION: optionalString,
  PRODUCT_MEDIA_BUCKET: optionalString,
  PRODUCT_MEDIA_BASE_URL: optionalUrl,
  PRODUCT_MEDIA_DELIVERY_MODE: z.enum(["cloudfront", "s3-presigned"]).default("cloudfront"),
  PRODUCT_MEDIA_S3_IMG_ALLOWED: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  LOG_LEVEL:      z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  METRICS_TOKEN: optionalString,
  OTEL_SERVICE_NAME: z.string().min(1).default("emebel"),
  OTEL_EXPORTER_OTLP_ENDPOINT: optionalUrl,
  RATE_LIMIT_STORE: z.enum(["memory", "valkey"]).default("memory"),
  RATE_LIMIT_PREFIX: optionalString,
  VALKEY_URL: optionalUrl,
  AUTH_LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(10),
  AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  AUTH_OTP_REQUEST_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
  AUTH_OTP_REQUEST_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  AUTH_OTP_VERIFY_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(10),
  AUTH_OTP_VERIFY_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  IDENTITY_LINK_REQUEST_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(3),
  IDENTITY_LINK_REQUEST_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
  IDENTITY_LINK_VERIFY_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
  IDENTITY_LINK_VERIFY_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(60),
  IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(3),
  IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
  IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
  IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(60),
  AUTH_PASSWORD_RESET_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100).default(5),
  AUTH_PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  AUTH_MAGIC_LINK_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(15),
  ACCOUNT_LINKING_POLICY: z.enum(["auto", "manual", "deny"]).default("manual"),
  AUTH_OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  AUTH_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  AUTH_OTP_LINK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  IDENTITY_RECOVERY_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
  AUTH_OTP_RECOVERY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
  AUTH_OTP_DESTINATION_MAX_REQUESTS: z.coerce.number().int().min(1).max(20).default(3),
  AUTH_OTP_DESTINATION_WINDOW_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  AUTH_OTP_IP_MAX_REQUESTS: z.coerce.number().int().min(1).max(100).default(10),
  AUTH_OTP_IP_WINDOW_SECONDS: z.coerce.number().int().min(60).max(86400).default(3600),
  AUTH_OTP_DEV_CODE: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().regex(/^\d{6}$/).optional(),
  ),
  AUTH_EMAIL_FROM: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GITHUB_CLIENT_ID: optionalString,
  GITHUB_CLIENT_SECRET: optionalString,
  TELEGRAM_CLIENT_ID: optionalString,
  TELEGRAM_CLIENT_SECRET: optionalString,
  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_OTP_TEST_CHAT_ID: optionalString,
  TELEGRAM_OTP_API_BASE_URL: optionalUrl,
  TELEGRAM_OTP_MESSAGE_TEMPLATE: optionalString,
  TELEGRAM_OTP_DELIVERY_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(5).default(3),
  TELEGRAM_OTP_DELIVERY_RETRY_BASE_MS: z.coerce.number().int().min(100).max(10000).default(500),
  TELEGRAM_OTP_DELIVERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  SHOPIFY_SHOP_DOMAIN: optionalString,
  SHOPIFY_STOREFRONT_ACCESS_TOKEN: optionalString,
  RESEND_API_KEY: optionalString,
  SEED_DEMO_DATA: z.enum(["true", "false"]).default("false"),
}).superRefine((data, ctx) => {
  const mediaSettings = [
    ["AWS_REGION", data.AWS_REGION],
    ["PRODUCT_MEDIA_BUCKET", data.PRODUCT_MEDIA_BUCKET],
    ["PRODUCT_MEDIA_BASE_URL", data.PRODUCT_MEDIA_BASE_URL],
  ] as const;
  const configuredMediaSettings = mediaSettings.filter(([, value]) => value !== undefined);
  if (configuredMediaSettings.length > 0 && configuredMediaSettings.length !== mediaSettings.length) {
    for (const [name, value] of mediaSettings) {
      if (value === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [name],
          message: "AWS_REGION, PRODUCT_MEDIA_BUCKET, and PRODUCT_MEDIA_BASE_URL must be configured together",
        });
      }
    }
  }

  if (data.PRODUCT_MEDIA_DELIVERY_MODE === "s3-presigned" && configuredMediaSettings.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["PRODUCT_MEDIA_DELIVERY_MODE"],
      message: "S3-presigned product media requires AWS_REGION, PRODUCT_MEDIA_BUCKET, and PRODUCT_MEDIA_BASE_URL",
    });
  }

  if (data.PRODUCT_MEDIA_BASE_URL) {
    const url = new URL(data.PRODUCT_MEDIA_BASE_URL);
    if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["PRODUCT_MEDIA_BASE_URL"],
        message: "PRODUCT_MEDIA_BASE_URL must be an HTTPS origin without a path, query, or fragment",
      });
    }
  }

  if (data.SEED_DEMO_DATA === "true" && data.NODE_ENV === "production") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SEED_DEMO_DATA"],
      message: "Demo seeding is prohibited in production",
    });
  }

  if (data.NODE_ENV === "production" && data.SESSION_SECRET.length < 32) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SESSION_SECRET"],
      message: "SESSION_SECRET must be at least 32 characters in production",
    });
  }

  if (data.NODE_ENV === "production" && data.RATE_LIMIT_STORE !== "valkey") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["RATE_LIMIT_STORE"],
      message: "RATE_LIMIT_STORE must be valkey in production",
    });
  }

  if (data.NODE_ENV === "production" && data.AUTH_OTP_DEV_CODE) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["AUTH_OTP_DEV_CODE"],
      message: "AUTH_OTP_DEV_CODE is only permitted outside production",
    });
  }

  if (data.FEATURE_TELEGRAM_OTP && !data.TELEGRAM_BOT_TOKEN) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["TELEGRAM_BOT_TOKEN"],
      message: "TELEGRAM_BOT_TOKEN is required when FEATURE_TELEGRAM_OTP is true",
    });
  }

  if (data.FEATURE_IDENTITY_RECOVERY && !data.FEATURE_TELEGRAM_OTP) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["FEATURE_IDENTITY_RECOVERY"],
      message: "FEATURE_TELEGRAM_OTP must be enabled for identity recovery",
    });
  }

  if (data.SESSION_IDLE_TIMEOUT_SECONDS >= data.SESSION_ABSOLUTE_TIMEOUT_HOURS * 3600) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["SESSION_IDLE_TIMEOUT_SECONDS"],
      message: "Session idle timeout must be shorter than its absolute timeout",
    });
  }

  if (data.RATE_LIMIT_STORE === "valkey" && !data.VALKEY_URL) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["VALKEY_URL"],
      message: "VALKEY_URL is required when RATE_LIMIT_STORE is valkey",
    });
  }

  if (data.RATE_LIMIT_STORE === "valkey" && !data.RATE_LIMIT_PREFIX) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["RATE_LIMIT_PREFIX"],
      message: "RATE_LIMIT_PREFIX is required when RATE_LIMIT_STORE is valkey",
    });
  }

  if (data.RATE_LIMIT_PREFIX && !/^[A-Za-z0-9._-]{1,64}$/.test(data.RATE_LIMIT_PREFIX)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["RATE_LIMIT_PREFIX"],
      message: "RATE_LIMIT_PREFIX must contain 1-64 letters, numbers, dots, underscores, or hyphens",
    });
  }

  if (data.VALKEY_URL) {
    try {
      const protocol = new URL(data.VALKEY_URL).protocol;
      if (protocol !== "redis:" && protocol !== "rediss:") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["VALKEY_URL"],
          message: "VALKEY_URL must use the redis or rediss protocol",
        });
      }
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["VALKEY_URL"],
        message: "VALKEY_URL must be a valid Redis-compatible URL",
      });
    }
  }

  if (
    data.NODE_ENV === "production"
    && data.METRICS_TOKEN
    && data.METRICS_TOKEN.length < 32
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["METRICS_TOKEN"],
      message: "METRICS_TOKEN must be at least 32 characters in production",
    });
  }

  if (data.SEED_DEMO_DATA === "true" && data.NODE_ENV !== "production") {
    try {
      const databaseUrl = new URL(data.DATABASE_URL);
      const host = databaseUrl.hostname.toLowerCase();
      if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message: "Demo seeding is restricted to local databases",
        });
      }
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "A valid DATABASE_URL is required for demo seeding",
      });
    }
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables:");
  parsed.error.issues.forEach((issue) => {
    console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  });
  process.exit(1);
}

// Production-only requirement: APP_ORIGIN must be set
if (parsed.data.NODE_ENV === "production" && !parsed.data.APP_ORIGIN) {
  console.error("❌ APP_ORIGIN is required in production (comma-separated list of allowed origins)");
  process.exit(1);
}

if (parsed.data.APP_ORIGIN) {
  const invalidOrigin = parsed.data.APP_ORIGIN
    .split(",")
    .map((origin) => origin.trim())
    .find((origin) => {
      try {
        const url = new URL(origin);
        return !["http:", "https:"].includes(url.protocol)
          || url.pathname !== "/"
          || Boolean(url.search)
          || Boolean(url.hash);
      } catch {
        return true;
      }
    });

  if (invalidOrigin) {
    console.error("❌ APP_ORIGIN must contain only valid HTTP or HTTPS origins");
    process.exit(1);
  }
}

export const env = parsed.data;
export type Env = typeof env;
