import { createClient } from "redis";
import { env } from "../../../config/env";
import { logger } from "../../../config/logger";
import type { SiteSettingsCache } from "../application/site-settings.service";

interface ValkeyCommands {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options: { EX: number }): Promise<string | null>;
  del(key: string): Promise<number>;
}

export function createValkeySiteSettingsCache(
  client: ValkeyCommands,
  namespace: string,
): SiteSettingsCache {
  return {
    get(key) {
      return client.get(`${namespace}:${key}`);
    },
    async set(key, value, ttlSeconds) {
      const result = await client.set(`${namespace}:${key}`, value, { EX: ttlSeconds });
      if (result !== "OK") throw new Error("Valkey did not acknowledge the site settings cache write");
    },
    async delete(key) {
      await client.del(`${namespace}:${key}`);
    },
  };
}

const client = env.VALKEY_URL
  ? createClient({ url: env.VALKEY_URL, disableOfflineQueue: true })
  : undefined;

client?.on("error", (error) => {
  logger.error({ errorType: error.name }, "Site settings Valkey client error");
});

let connectPromise: Promise<void> | undefined;
let closePromise: Promise<void> | undefined;

async function ensureConnected(): Promise<void> {
  if (!client || client.isReady) return;
  if (!connectPromise) {
    connectPromise = client.connect().then(
      () => undefined,
      (error: unknown) => {
        connectPromise = undefined;
        throw error;
      },
    );
  }
  return connectPromise;
}

const commands: ValkeyCommands | undefined = client
  ? {
      get: async (key) => {
        await ensureConnected();
        return client.get(key);
      },
      set: async (key, value, options) => {
        await ensureConnected();
        return client.set(key, value, options);
      },
      del: async (key) => {
        await ensureConnected();
        return client.del(key);
      },
    }
  : undefined;

export const siteSettingsCache = commands
  ? createValkeySiteSettingsCache(
      commands,
      `emebel:${env.RATE_LIMIT_PREFIX ?? "local"}:site-settings`,
    )
  : undefined;

export async function closeSiteSettingsCache(): Promise<void> {
  if (!client) return;
  if (closePromise) return closePromise;
  if (connectPromise) await connectPromise;
  if (!client.isReady) {
    client.destroy();
    closePromise = Promise.resolve();
    return closePromise;
  }
  closePromise = client.quit().then(
    () => undefined,
    (error: unknown) => {
      throw error;
    },
  );
  return closePromise;
}
