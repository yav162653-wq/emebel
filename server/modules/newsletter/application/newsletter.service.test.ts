import assert from "node:assert/strict";
import test from "node:test";
import { ConflictError } from "../../../utils/errors";
import type { NewsletterRepository } from "../domain/newsletter.repository";
import { createNewsletterService } from "./newsletter.service";

const subscriber = {
  id: 12,
  email: "member@example.com",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
};

function createRepository(
  overrides: Partial<NewsletterRepository> = {},
): NewsletterRepository {
  return {
    async findByEmail() {
      return null;
    },
    async create(email) {
      return { ...subscriber, email };
    },
    ...overrides,
  };
}

test("newsletter service normalizes email before lookup and creation", async () => {
  const calls: string[] = [];
  const service = createNewsletterService({
    repository: createRepository({
      async findByEmail(email) {
        calls.push(`find:${email}`);
        return null;
      },
      async create(email) {
        calls.push(`create:${email}`);
        return { ...subscriber, email };
      },
    }),
  });

  assert.deepEqual(await service.subscribe("  Member@Example.COM  "), {
    ok: true,
    message: "Subscribed successfully",
  });
  assert.deepEqual(calls, [
    "find:member@example.com",
    "create:member@example.com",
  ]);
});

test("newsletter service returns a 409 conflict for an existing email", async () => {
  let created = false;
  const service = createNewsletterService({
    repository: createRepository({
      async findByEmail() {
        return subscriber;
      },
      async create(email) {
        created = true;
        return { ...subscriber, email };
      },
    }),
  });

  await assert.rejects(
    service.subscribe(subscriber.email),
    (error: unknown) => error instanceof ConflictError && error.statusCode === 409,
  );
  assert.equal(created, false);
});

test("newsletter service preserves a unique-constraint error from a racing create", async () => {
  const uniqueError = Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
  });
  const service = createNewsletterService({
    repository: createRepository({
      async create() {
        throw uniqueError;
      },
    }),
  });

  await assert.rejects(service.subscribe(subscriber.email), (error: unknown) => (
    error === uniqueError
  ));
});
