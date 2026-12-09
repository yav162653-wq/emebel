import { env } from "../../config/env";
import { IdentityService } from "./application/identity.service";
import { IdentityRecoveryService } from "./application/identity-recovery.service";
import { IdentitySessionService } from "./application/identity-session.service";
import { OtpService } from "./application/otp.service";
import { ExternalAuthService } from "./application/external-auth.service";
import { PrismaIdentityRepository } from "./infrastructure/prisma-identity.repository";
import { PrismaIdentityRecoveryRepository } from "./infrastructure/prisma-identity-recovery.repository";
import { PrismaIdentitySessionRepository } from "./infrastructure/prisma-identity-session.repository";
import { BcryptPasswordHasher } from "./infrastructure/bcrypt-password.hasher";
import { CryptoOneTimeTokenService } from "./infrastructure/crypto-token.service";
import { HmacOAuthProofFactory } from "./infrastructure/crypto-oauth-proof";
import { PrismaExternalAuthTransactionStore } from "./infrastructure/prisma-external-auth-transaction.store";
import { createGoogleOidcProvider, createTelegramOidcProvider } from "./infrastructure/oidc-external-auth.provider";
import { GitHubExternalAuthProvider } from "./infrastructure/github-external-auth.provider";
import { AppleIdentityProvider } from "./infrastructure/apple-identity.provider";
import { HmacOtpSecretHasher } from "./infrastructure/crypto-otp-hasher";
import { PrismaOtpChallengeRepository } from "./infrastructure/prisma-otp.repository";
import { SmsOtpProvider } from "./infrastructure/sms-otp.provider";
import { TelegramOtpProvider } from "./infrastructure/telegram-otp.provider";
import { DevelopmentOtpProvider } from "./infrastructure/development-otp.provider";
import { ResendEmailSender } from "./infrastructure/resend-email.sender";
import { permissionResolver } from "../rbac/rbac.composition";
import { logger } from "../../config/logger";

export const identityAppOrigin = (env.APP_ORIGIN ?? `http://localhost:${env.PORT}`)
  .split(",")[0]
  .trim();

const tokenService = new CryptoOneTimeTokenService();
export const identitySessionService = new IdentitySessionService(
  new PrismaIdentitySessionRepository(),
);

const otpSecretHasher = new HmacOtpSecretHasher(env.SESSION_SECRET);
const devOtpCode = env.AUTH_OTP_DEV_CODE;
const otpProviders = devOtpCode
  ? [
      new DevelopmentOtpProvider("telegram_otp"),
      new DevelopmentOtpProvider("sms_otp"),
    ]
  : [
      ...(env.FEATURE_TELEGRAM_OTP && env.TELEGRAM_BOT_TOKEN
        ? [
            new TelegramOtpProvider({
              botToken: env.TELEGRAM_BOT_TOKEN,
              ...(env.TELEGRAM_OTP_API_BASE_URL
                ? { apiBaseUrl: env.TELEGRAM_OTP_API_BASE_URL }
                : {}),
              messageTemplate: env.TELEGRAM_OTP_MESSAGE_TEMPLATE
                ?? "Your verification code is {code}. It expires in {ttlMinutes} minutes.",
              maxAttempts: env.TELEGRAM_OTP_DELIVERY_MAX_ATTEMPTS,
              retryBaseMs: env.TELEGRAM_OTP_DELIVERY_RETRY_BASE_MS,
              timeoutMs: env.TELEGRAM_OTP_DELIVERY_TIMEOUT_MS,
              ttlMinutes: Math.ceil(env.AUTH_OTP_TTL_SECONDS / 60),
              logger,
            }),
          ]
        : []),
      new SmsOtpProvider(),
    ];

export const otpService = new OtpService({
  repository: new PrismaOtpChallengeRepository(),
  providers: otpProviders,
  hasher: otpSecretHasher,
  config: {
    ttlSeconds: env.AUTH_OTP_TTL_SECONDS,
    maxAttempts: env.AUTH_OTP_MAX_ATTEMPTS,
    linkMaxAttempts: env.AUTH_OTP_LINK_MAX_ATTEMPTS,
    recoveryMaxAttempts: env.AUTH_OTP_RECOVERY_MAX_ATTEMPTS,
    limits: {
      destinationMaxRequests: env.AUTH_OTP_DESTINATION_MAX_REQUESTS,
      destinationWindowMs: env.AUTH_OTP_DESTINATION_WINDOW_SECONDS * 1000,
      ipMaxRequests: env.AUTH_OTP_IP_MAX_REQUESTS,
      ipWindowMs: env.AUTH_OTP_IP_WINDOW_SECONDS * 1000,
    },
  },
  ...(devOtpCode ? { generateCode: () => devOtpCode } : {}),
});

export const identityService = new IdentityService({
  repository: new PrismaIdentityRepository(),
  passwordHasher: new BcryptPasswordHasher(),
  tokenService,
  emailSender: new ResendEmailSender(env.AUTH_EMAIL_FROM),
  appOrigin: identityAppOrigin,
  magicLinkTtlMs: env.AUTH_MAGIC_LINK_TTL_MINUTES * 60 * 1000,
  permissionsForRole: (role) => permissionResolver.resolve(role),
  accountLinkingPolicy: env.ACCOUNT_LINKING_POLICY,
});

export const identityRecoveryService = new IdentityRecoveryService({
  repository: new PrismaIdentityRecoveryRepository(),
  otpService,
  verifyAdminPassword: (userId, password) =>
    identityService.verifyAdminPasswordForUser(userId, password),
  config: {
    enabled: env.FEATURE_IDENTITY_RECOVERY
      && env.FEATURE_TELEGRAM_OTP
      && Boolean(env.TELEGRAM_BOT_TOKEN),
    otpTtlSeconds: env.AUTH_OTP_TTL_SECONDS,
    resendCooldownSeconds: env.IDENTITY_RECOVERY_RESEND_COOLDOWN_SECONDS,
    maxAttempts: env.AUTH_OTP_RECOVERY_MAX_ATTEMPTS,
  },
});

function externalCallbackUri(provider: "google" | "github" | "telegram") {
  const configuredOrigin = env.APP_ORIGIN?.split(",")[0]?.trim();
  return configuredOrigin
    ? new URL(`/api/auth/external/${provider}/callback`, configuredOrigin).toString()
    : undefined;
}

const externalProviders = [
  new AppleIdentityProvider(),
  createGoogleOidcProvider({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: externalCallbackUri("google"),
  }),
  new GitHubExternalAuthProvider({
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
    redirectUri: externalCallbackUri("github"),
  }),
  createTelegramOidcProvider({
    clientId: env.TELEGRAM_CLIENT_ID,
    clientSecret: env.TELEGRAM_CLIENT_SECRET,
    redirectUri: externalCallbackUri("telegram"),
  }),
];

export const externalAuthService = new ExternalAuthService({
  providers: externalProviders,
  transactions: new PrismaExternalAuthTransactionStore(),
  tokenService,
  proofFactory: new HmacOAuthProofFactory(env.SESSION_SECRET),
  identity: identityService,
  transactionTtlMs: 10 * 60 * 1000,
});