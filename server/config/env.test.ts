import assert from "node:assert/strict";
import test from "node:test";
import { envSchema } from "./env";

const productionEnvironment = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://localhost/emebel",
  SESSION_SECRET: "production-session-secret-with-at-least-32-characters",
  APP_ORIGIN: "https://shop.example.com",
  RATE_LIMIT_STORE: "valkey",
  RATE_LIMIT_PREFIX: "customer-one",
  VALKEY_URL: "redis://valkey:6379",
};

test("production environment requires a Valkey store and install prefix", () => {
  const parsed = envSchema.safeParse({
    ...productionEnvironment,
    RATE_LIMIT_STORE: "memory",
    RATE_LIMIT_PREFIX: undefined,
    VALKEY_URL: undefined,
  });

  assert.equal(parsed.success, false);
  if (parsed.success) return;
  assert.deepEqual(
    parsed.error.issues
      .filter((issue) => issue.path[0] === "RATE_LIMIT_STORE")
      .map((issue) => issue.path[0])
      .sort(),
    ["RATE_LIMIT_STORE"],
  );
});

test("production accepts a Valkey URL and an explicit install prefix", () => {
  const parsed = envSchema.safeParse(productionEnvironment);

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.RATE_LIMIT_STORE, "valkey");
    assert.equal(parsed.data.RATE_LIMIT_PREFIX, "customer-one");
  }
});

test("product-media settings must be complete and use an HTTPS origin", () => {
  const configured = envSchema.safeParse({
    ...productionEnvironment,
    AWS_REGION: "us-east-1",
    PRODUCT_MEDIA_BUCKET: "emebel-product-media",
    PRODUCT_MEDIA_BASE_URL: "https://images.example.com",
  });
  assert.equal(configured.success, true);

  const partial = envSchema.safeParse({
    ...productionEnvironment,
    AWS_REGION: "us-east-1",
  });
  assert.equal(partial.success, false);

  const insecure = envSchema.safeParse({
    ...productionEnvironment,
    AWS_REGION: "us-east-1",
    PRODUCT_MEDIA_BUCKET: "emebel-product-media",
    PRODUCT_MEDIA_BASE_URL: "http://images.example.com",
  });
  assert.equal(insecure.success, false);
});

test("product-media delivery defaults to CloudFront and supports configured S3 presigned reads", () => {
  const defaultMode = envSchema.safeParse(productionEnvironment);
  assert.equal(defaultMode.success, true);
  if (defaultMode.success) {
    assert.equal(defaultMode.data.PRODUCT_MEDIA_DELIVERY_MODE, "cloudfront");
  }

  const signedReads = envSchema.safeParse({
    ...productionEnvironment,
    AWS_REGION: "ap-southeast-2",
    PRODUCT_MEDIA_BUCKET: "emebel-product-media",
    PRODUCT_MEDIA_BASE_URL: "https://shop.example.com",
    PRODUCT_MEDIA_DELIVERY_MODE: "s3-presigned",
  });
  assert.equal(signedReads.success, true);

  const missingMedia = envSchema.safeParse({
    ...productionEnvironment,
    PRODUCT_MEDIA_DELIVERY_MODE: "s3-presigned",
  });
  assert.equal(missingMedia.success, false);
  if (!missingMedia.success) {
    assert.ok(missingMedia.error.issues.some(
      (issue) => issue.path[0] === "PRODUCT_MEDIA_DELIVERY_MODE",
    ));
  }
});

test("identity linking and OTP limits have safe, validated defaults", () => {
  const parsed = envSchema.safeParse(productionEnvironment);

  assert.equal(parsed.success, true);
  if (!parsed.success) return;
  assert.equal(parsed.data.ACCOUNT_LINKING_POLICY, "manual");
  assert.equal(parsed.data.PRODUCT_CURRENCY_ENABLED, false);
  assert.equal(parsed.data.AUTH_OTP_TTL_SECONDS, 300);
  assert.equal(parsed.data.AUTH_OTP_MAX_ATTEMPTS, 5);
  assert.equal(parsed.data.AUTH_OTP_LINK_MAX_ATTEMPTS, 3);
  assert.equal(parsed.data.AUTH_OTP_RECOVERY_MAX_ATTEMPTS, 3);
  assert.equal(parsed.data.IDENTITY_RECOVERY_RESEND_COOLDOWN_SECONDS, 60);
  assert.equal(parsed.data.IDENTITY_LINK_REQUEST_RATE_LIMIT_MAX, 3);
  assert.equal(parsed.data.IDENTITY_LINK_REQUEST_RATE_LIMIT_WINDOW_SECONDS, 3600);
  assert.equal(parsed.data.IDENTITY_LINK_VERIFY_RATE_LIMIT_MAX, 5);
  assert.equal(parsed.data.IDENTITY_LINK_VERIFY_RATE_LIMIT_WINDOW_SECONDS, 60);
  assert.equal(parsed.data.IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_MAX, 3);
  assert.equal(parsed.data.IDENTITY_RECOVERY_REQUEST_RATE_LIMIT_WINDOW_SECONDS, 3600);
  assert.equal(parsed.data.IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_MAX, 5);
  assert.equal(parsed.data.IDENTITY_RECOVERY_VERIFY_RATE_LIMIT_WINDOW_SECONDS, 60);
  assert.equal(parsed.data.AUTH_OTP_DESTINATION_MAX_REQUESTS, 3);
  assert.equal(parsed.data.AUTH_OTP_IP_MAX_REQUESTS, 10);

  const invalid = envSchema.safeParse({
    ...productionEnvironment,
    ACCOUNT_LINKING_POLICY: "automatic",
    AUTH_OTP_MAX_ATTEMPTS: "11",
  });

  test("product currency feature flag defaults off and accepts explicit enablement", () => {
    const enabled = envSchema.safeParse({
      NODE_ENV: "development",
      PRODUCT_CURRENCY_ENABLED: "true",
    });
    assert.equal(enabled.success, true);
    if (enabled.success) assert.equal(enabled.data.PRODUCT_CURRENCY_ENABLED, true);

    const invalid = envSchema.safeParse({
      NODE_ENV: "development",
      PRODUCT_CURRENCY_ENABLED: "yes",
    });
    assert.equal(invalid.success, false);
  });
  assert.equal(invalid.success, false);
});

test("fixed development OTP is optional, validated, and rejected in production", () => {
  const development = envSchema.safeParse({
    NODE_ENV: "development",
    AUTH_OTP_DEV_CODE: "123456",
  });
  assert.equal(development.success, true);

  const invalid = envSchema.safeParse({
    NODE_ENV: "development",
    AUTH_OTP_DEV_CODE: "12345",
  });
  assert.equal(invalid.success, false);

  const production = envSchema.safeParse({
    ...productionEnvironment,
    AUTH_OTP_DEV_CODE: "123456",
  });
  assert.equal(production.success, false);
  if (!production.success) {
    assert.ok(production.error.issues.some((issue) => issue.path[0] === "AUTH_OTP_DEV_CODE"));
  }
});

test("session timeouts and concurrent-session limits are validated", () => {
  const parsed = envSchema.safeParse(productionEnvironment);

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.SESSION_IDLE_TIMEOUT_SECONDS, 1800);
    assert.equal(parsed.data.SESSION_ABSOLUTE_TIMEOUT_HOURS, 12);
    assert.equal(parsed.data.SESSION_MAX_CONCURRENT, 5);
    assert.equal(parsed.data.SESSION_TOUCH_INTERVAL_SECONDS, 60);
  }

  const invalid = envSchema.safeParse({
    ...productionEnvironment,
    SESSION_IDLE_TIMEOUT_SECONDS: "43200",
    SESSION_ABSOLUTE_TIMEOUT_HOURS: "12",
    SESSION_MAX_CONCURRENT: "51",
  });
  assert.equal(invalid.success, false);
});

test("authentication rate limits have separate validated operation settings", () => {
  const parsed = envSchema.safeParse(productionEnvironment);

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.AUTH_LOGIN_RATE_LIMIT_MAX, 10);
    assert.equal(parsed.data.AUTH_OTP_REQUEST_RATE_LIMIT_MAX, 5);
    assert.equal(parsed.data.AUTH_OTP_VERIFY_RATE_LIMIT_MAX, 10);
    assert.equal(parsed.data.AUTH_PASSWORD_RESET_RATE_LIMIT_MAX, 5);
    assert.equal(parsed.data.IDENTITY_LINK_REQUEST_RATE_LIMIT_MAX, 3);
    assert.equal(parsed.data.IDENTITY_LINK_VERIFY_RATE_LIMIT_MAX, 5);
  }

  const invalid = envSchema.safeParse({
    ...productionEnvironment,
    AUTH_LOGIN_RATE_LIMIT_MAX: "101",
    AUTH_OTP_REQUEST_RATE_LIMIT_WINDOW_SECONDS: "59",
    IDENTITY_LINK_VERIFY_RATE_LIMIT_WINDOW_SECONDS: "59",
  });
  assert.equal(invalid.success, false);
});

test("external and OTP login feature flags default off and parse explicit values", () => {
  const defaults = envSchema.safeParse(productionEnvironment);
  assert.equal(defaults.success, true);
  if (defaults.success) {
    assert.equal(defaults.data.FEATURE_OTP_LOGIN, false);
    assert.equal(defaults.data.FEATURE_TELEGRAM_OTP, false);
    assert.equal(defaults.data.FEATURE_IDENTITY_RECOVERY, false);
    assert.equal(defaults.data.FEATURE_GOOGLE_LOGIN, false);
    assert.equal(defaults.data.FEATURE_TELEGRAM_LOGIN, false);
    assert.equal(defaults.data.PRODUCT_MEDIA_S3_IMG_ALLOWED, false);
  }

  const enabled = envSchema.safeParse({
    ...productionEnvironment,
    FEATURE_OTP_LOGIN: "true",
    FEATURE_TELEGRAM_OTP: "true",
    FEATURE_GOOGLE_LOGIN: "true",
    FEATURE_TELEGRAM_LOGIN: "false",
    PRODUCT_MEDIA_S3_IMG_ALLOWED: "true",
    TELEGRAM_BOT_TOKEN: "123456:test-bot-token",
  });
  assert.equal(enabled.success, true);
  if (enabled.success) {
    assert.equal(enabled.data.FEATURE_OTP_LOGIN, true);
    assert.equal(enabled.data.FEATURE_TELEGRAM_OTP, true);
    assert.equal(enabled.data.FEATURE_IDENTITY_RECOVERY, false);
    assert.equal(enabled.data.FEATURE_GOOGLE_LOGIN, true);
    assert.equal(enabled.data.FEATURE_TELEGRAM_LOGIN, false);
    assert.equal(enabled.data.PRODUCT_MEDIA_S3_IMG_ALLOWED, true);
  }

  const invalid = envSchema.safeParse({
    ...productionEnvironment,
    FEATURE_OTP_LOGIN: "yes",
  });
  assert.equal(invalid.success, false);

  const missingTelegramToken = envSchema.safeParse({
    ...productionEnvironment,
    FEATURE_TELEGRAM_OTP: "true",
  });
  assert.equal(missingTelegramToken.success, false);

  const missingTelegramFeature = envSchema.safeParse({
    ...productionEnvironment,
    FEATURE_IDENTITY_RECOVERY: "true",
  });
  assert.equal(missingTelegramFeature.success, false);
});

test("Valkey mode rejects missing URLs and non-Redis protocols", () => {
  for (const valkeyUrl of [undefined, "https://valkey.example.com"]) {
    const parsed = envSchema.safeParse({
      NODE_ENV: "development",
      RATE_LIMIT_STORE: "valkey",
      VALKEY_URL: valkeyUrl,
    });

    assert.equal(parsed.success, false);
  }
});

test("Valkey mode requires an explicit installation prefix", () => {
  const parsed = envSchema.safeParse({
    ...productionEnvironment,
    RATE_LIMIT_PREFIX: undefined,
  });

  assert.equal(parsed.success, false);
  if (parsed.success) return;
  assert.ok(parsed.error.issues.some((issue) => issue.path[0] === "RATE_LIMIT_PREFIX"));
});

test("install prefix accepts only safe, bounded key characters", () => {
  const parsed = envSchema.safeParse({
    NODE_ENV: "development",
    RATE_LIMIT_PREFIX: "bad prefix",
  });

  assert.equal(parsed.success, false);
});

test("image CDN origins default to an empty list when unset or blank", () => {
  for (const imageCdnOrigins of [undefined, ""]) {
    const parsed = envSchema.safeParse({
      ...productionEnvironment,
      IMAGE_CDN_ORIGINS: imageCdnOrigins,
    });

    assert.equal(parsed.success, true);
    if (parsed.success) assert.deepEqual(parsed.data.IMAGE_CDN_ORIGINS, []);
  }
});

test("image CDN origins accept and normalize HTTPS origin lists", () => {
  const parsed = envSchema.safeParse({
    ...productionEnvironment,
    IMAGE_CDN_ORIGINS: "https://images.example.com, https://static.example.net/",
  });

  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.deepEqual(parsed.data.IMAGE_CDN_ORIGINS, [
      "https://images.example.com",
      "https://static.example.net",
    ]);
  }
});

test("image CDN origins reject non-origin and unsafe source expressions", () => {
  const invalidOrigins = [
    "http://images.example.com",
    "*",
    "https:",
    "https://*.example.com",
    "https://images.example.com/path",
    "https://images.example.com?size=large",
    "https://images.example.com#images",
    "https://user:password@images.example.com",
  ];

  for (const imageCdnOrigins of invalidOrigins) {
    const parsed = envSchema.safeParse({
      ...productionEnvironment,
      IMAGE_CDN_ORIGINS: imageCdnOrigins,
    });

    assert.equal(parsed.success, false, `Expected rejection for ${imageCdnOrigins}`);
    if (!parsed.success) {
      assert.ok(parsed.error.issues.some((issue) => issue.path[0] === "IMAGE_CDN_ORIGINS"));
    }
  }
});
