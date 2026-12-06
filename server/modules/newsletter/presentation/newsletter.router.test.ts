import assert from "node:assert/strict";
import test from "node:test";
import { createNewsletterService } from "../application/newsletter.service";
import type { NewsletterRepository } from "../domain/newsletter.repository";
import { ConflictError } from "../../../utils/errors";
import { startHttpTestServer } from "../../../test-utils/http";
import { createNewsletterRouter } from "./newsletter.router";
import type { NewsletterService } from "../application/newsletter.service";

function createService(
  overrides: Partial<NewsletterService> = {},
): NewsletterService {
  return {
    async subscribe() {
      return { ok: true, message: "Subscribed successfully" };
    },
    ...overrides,
  };
}

test("newsletter subscribe is public and returns the 201 response", async (t) => {
  let submittedEmail: string | undefined;
  const baseUrl = await startHttpTestServer(
    t,
    createNewsletterRouter(createService({
      async subscribe(email) {
        submittedEmail = email;
        return { ok: true, message: "Subscribed successfully" };
      },
    })),
    { mountPath: "/api/newsletter" },
  );

  const response = await fetch(`${baseUrl}/api/newsletter`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "Member@example.com" }),
  });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), {
    ok: true,
    message: "Subscribed successfully",
  });
  assert.equal(submittedEmail, "Member@example.com");
});

test("newsletter subscribe rejects invalid input before calling the service", async (t) => {
  let called = false;
  const baseUrl = await startHttpTestServer(
    t,
    createNewsletterRouter(createService({
      async subscribe() {
        called = true;
        return { ok: true, message: "Subscribed successfully" };
      },
    })),
    { mountPath: "/api/newsletter" },
  );

  const response = await fetch(`${baseUrl}/api/newsletter`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "not-an-email" }),
  });

  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test("newsletter duplicate subscription retains the 409 response", async (t) => {
  const baseUrl = await startHttpTestServer(
    t,
    createNewsletterRouter(createService({
      async subscribe() {
        throw new ConflictError("Email is already subscribed");
      },
    })),
    { mountPath: "/api/newsletter" },
  );

  const response = await fetch(`${baseUrl}/api/newsletter`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "member@example.com" }),
  });

  assert.equal(response.status, 409);
});

test("newsletter concurrent unique constraint failure remains a 500 response", async (t) => {
  const uniqueError = Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
  });
  const repository: NewsletterRepository = {
    async findByEmail() {
      return null;
    },
    async create(email) {
      throw uniqueError;
    },
  };
  const service = createNewsletterService({ repository });
  const baseUrl = await startHttpTestServer(
    t,
    createNewsletterRouter(service),
    { mountPath: "/api/newsletter" },
  );

  const response = await fetch(`${baseUrl}/api/newsletter`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "member@example.com" }),
  });

  assert.equal(response.status, 500);
});
