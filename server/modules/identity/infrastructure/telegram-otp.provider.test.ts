import assert from "node:assert/strict";
import test from "node:test";
import { DomainError } from "../../../../packages/kernel/src";
import { TelegramOtpProvider } from "./telegram-otp.provider";

test("Telegram OTP sends through Bot API with configured template", async () => {
  let requestUrl = "";
  let requestBody = "";
  const provider = new TelegramOtpProvider({
    botToken: "secret-bot-token",
    apiBaseUrl: "https://telegram.test",
    messageTemplate: "Code {code}, expires {ttlMinutes}m",
    maxAttempts: 2,
    retryBaseMs: 1,
    timeoutMs: 1000,
    ttlMinutes: 5,
    fetchImpl: async (input, init) => {
      requestUrl = String(input);
      requestBody = String(init?.body);
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });

  await provider.send({
    destination: "@member",
    code: "123456",
    challengeId: "challenge-1",
  });

  assert.equal(requestUrl, "https://telegram.test/botsecret-bot-token/sendMessage");
  assert.deepEqual(JSON.parse(requestBody), {
    chat_id: "@member",
    text: "Code 123456, expires 5m",
    disable_web_page_preview: true,
  });
});

test("Telegram OTP retries 429 responses and does not leak the bot token", async () => {
  let attempts = 0;
  const warnings: object[] = [];
  const provider = new TelegramOtpProvider({
    botToken: "secret-bot-token",
    apiBaseUrl: "https://telegram.test",
    messageTemplate: "Code {code}",
    maxAttempts: 2,
    retryBaseMs: 1,
    timeoutMs: 1000,
    ttlMinutes: 5,
    sleep: async () => {},
    logger: {
      info: () => {},
      warn: (bindings) => warnings.push(bindings),
    },
    fetchImpl: async () => {
      attempts += 1;
      return new Response(
        JSON.stringify({
          ok: false,
          description: "Too Many Requests",
          error_code: 429,
          parameters: { retry_after: 1 },
        }),
        { status: 429, headers: { "content-type": "application/json" } },
      );
    },
  });

  await assert.rejects(
    provider.send({
      destination: "@member",
      code: "123456",
      challengeId: "challenge-1",
    }),
    (error: unknown) => error instanceof DomainError
      && error.code === "OTP_PROVIDER_UNAVAILABLE",
  );
  assert.equal(attempts, 2);
  assert.equal(JSON.stringify(warnings).includes("secret-bot-token"), false);
});
