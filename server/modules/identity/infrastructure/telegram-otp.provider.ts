import { DomainError, systemClock, type Clock } from "../../../../packages/kernel/src";
import type { OtpProvider } from "../domain/otp";

export interface TelegramOtpProviderConfig {
  botToken: string;
  apiBaseUrl?: string;
  messageTemplate: string;
  maxAttempts: number;
  retryBaseMs: number;
  timeoutMs: number;
  ttlMinutes: number;
  logger?: {
    info: (bindings: object, message: string) => void;
    warn: (bindings: object, message: string) => void;
  };
  fetchImpl?: typeof fetch;
  clock?: Clock;
  sleep?: (milliseconds: number) => Promise<void>;
}

interface TelegramApiResponse {
  ok: boolean;
  description?: string;
  error_code?: number;
  parameters?: {
    retry_after?: number;
  };
}

export class TelegramOtpProvider implements OtpProvider {
  readonly channel = "telegram_otp" as const;
  private readonly clock: Clock;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (milliseconds: number) => Promise<void>;

  constructor(private readonly config: TelegramOtpProviderConfig) {
    this.clock = config.clock ?? systemClock;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.sleep = config.sleep ?? ((milliseconds) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)));
  }

  async send(input: { destination: string; code: string; challengeId: string }): Promise<void> {
    if (!this.config.botToken) {
      throw new DomainError("OTP_PROVIDER_NOT_CONFIGURED", "Telegram OTP delivery is not configured");
    }

    const chatId = input.destination.trim();
    if (!chatId) {
      throw new DomainError("OTP_PROVIDER_UNAVAILABLE", "Telegram destination is invalid");
    }

    const text = this.config.messageTemplate
      .replaceAll("{code}", input.code)
      .replaceAll("{ttlMinutes}", String(this.config.ttlMinutes));
    const baseUrl = (this.config.apiBaseUrl ?? "https://api.telegram.org").replace(/\/$/, "");
    const url = `${baseUrl}/bot${this.config.botToken}/sendMessage`;

    let lastError: unknown;
    for (let attempt = 1; attempt <= this.config.maxAttempts; attempt += 1) {
      const startedAt = this.clock.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.config.timeoutMs);
      try {
        const response = await this.fetchImpl(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        const payload = await response.json() as TelegramApiResponse;
        if (response.ok && payload.ok) {
          this.config.logger?.info(
            {
              channel: "telegram_otp",
              challengeId: input.challengeId,
              attempt,
              durationMs: this.clock.now().getTime() - startedAt.getTime(),
            },
            "Telegram OTP delivered",
          );
          return;
        }

        const retryAfterSeconds = payload.parameters?.retry_after;
        lastError = new DomainError(
          "OTP_PROVIDER_UNAVAILABLE",
          "Telegram OTP delivery failed",
        );
        const retriable = response.status === 429 || response.status >= 500;
        this.config.logger?.warn(
          {
            channel: "telegram_otp",
            challengeId: input.challengeId,
            attempt,
            status: response.status,
            retriable,
          },
          "Telegram OTP delivery attempt failed",
        );
        if (!retriable || attempt === this.config.maxAttempts) break;

        const retryMs = retryAfterSeconds
          ? retryAfterSeconds * 1000
          : this.config.retryBaseMs * (2 ** (attempt - 1));
        await this.sleep(retryMs);
      } catch (error) {
        clearTimeout(timeout);
        lastError = error;
        this.config.logger?.warn(
          {
            channel: "telegram_otp",
            challengeId: input.challengeId,
            attempt,
            transportError: true,
          },
          "Telegram OTP delivery attempt failed",
        );
        if (attempt === this.config.maxAttempts) break;
        await this.sleep(this.config.retryBaseMs * (2 ** (attempt - 1)));
      }
    }

    if (lastError instanceof DomainError) throw lastError;
    throw new DomainError("OTP_PROVIDER_UNAVAILABLE", "Telegram OTP delivery failed");
  }
}
