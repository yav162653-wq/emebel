import { RedisStore, type RedisReply } from "rate-limit-redis";
import { createClient } from "redis";
import type { Store } from "express-rate-limit";
import { env } from "./env";
import { logger } from "./logger";
import { RateLimitStoreUnavailableError } from "../utils/errors";

export type RateLimitStoreFactory = (limiterName: string) => Store;

function isRedisReplyValue(value: unknown): value is string | number | boolean {
  return typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function normalizeRedisReply(reply: unknown): RedisReply {
  if (isRedisReplyValue(reply)) {
    return reply;
  }
  if (Array.isArray(reply) && reply.every(isRedisReplyValue)) {
    return reply;
  }
  throw new RateLimitStoreUnavailableError();
}

export function createRateLimitStoreFactory(
  sendCommand: (...args: string[]) => Promise<unknown>,
  installPrefix: string,
): RateLimitStoreFactory {
  return (limiterName) => {
    const guardedSendCommand = async (...args: string[]): Promise<RedisReply> => {
      try {
        return normalizeRedisReply(await sendCommand(...args));
      } catch {
        throw new RateLimitStoreUnavailableError();
      }
    };

    return new RedisStore({
      prefix: `emebel:${installPrefix}:${limiterName}:`,
      sendCommand: guardedSendCommand,
    });
  };
}

function requiredValkeyUrl(): string {
  if (!env.VALKEY_URL) {
    throw new Error("VALKEY_URL is required when RATE_LIMIT_STORE is valkey");
  }
  return env.VALKEY_URL;
}

const valkeyClient = env.RATE_LIMIT_STORE === "valkey"
  ? createClient({
      url: requiredValkeyUrl(),
      disableOfflineQueue: true,
    })
  : undefined;

valkeyClient?.on("error", (error) => {
  logger.error({ errorType: error.name }, "Rate limit store client error");
});

const configuredStoreFactory = valkeyClient && env.RATE_LIMIT_PREFIX
  ? createRateLimitStoreFactory(
      async (...args) => {
        if (!valkeyClient.isReady) {
          await connectRateLimitStore();
        }
        try {
          return await valkeyClient.sendCommand(args);
        } catch {
          throw new RateLimitStoreUnavailableError();
        }
      },
      env.RATE_LIMIT_PREFIX,
    )
  : undefined;

let connectPromise: Promise<void> | undefined;
let closePromise: Promise<void> | undefined;

export async function connectRateLimitStore(): Promise<void> {
  if (!valkeyClient || valkeyClient.isReady) {
    return;
  }
  if (!connectPromise) {
    connectPromise = valkeyClient.connect().then(
      () => undefined,
      () => {
        connectPromise = undefined;
        throw new RateLimitStoreUnavailableError();
      },
    );
  }
  return connectPromise;
}

export async function pingRateLimitStore(): Promise<void> {
  if (!valkeyClient) {
    return;
  }
  if (!valkeyClient.isReady) {
    throw new RateLimitStoreUnavailableError();
  }
  try {
    await valkeyClient.ping();
  } catch {
    throw new RateLimitStoreUnavailableError();
  }
}

export function closeRateLimitStore(): Promise<void> {
  if (!valkeyClient || closePromise) {
    return closePromise ?? Promise.resolve();
  }
  if (!valkeyClient.isReady) {
    valkeyClient.destroy();
    closePromise = Promise.resolve();
    return closePromise;
  }
  closePromise = valkeyClient.quit().then(
    () => undefined,
    () => {
      throw new RateLimitStoreUnavailableError();
    },
  );
  return closePromise;
}

export function getRateLimitStoreFactory(): RateLimitStoreFactory | undefined {
  return configuredStoreFactory;
}
