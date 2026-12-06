import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaNewsletterRepository } from "./prisma-newsletter.repository";

const subscriber = {
  id: 12,
  email: "member@example.com",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
};

test("Prisma newsletter repository performs the email lookup and create queries", async () => {
  const calls: Array<{ operation: string; input: unknown }> = [];
  const client = {
    newsletter: {
      async findUnique(input: unknown) {
        calls.push({ operation: "findUnique", input });
        return subscriber;
      },
      async create(input: unknown) {
        calls.push({ operation: "create", input });
        return subscriber;
      },
    },
  } as unknown as typeof db;
  const repository = new PrismaNewsletterRepository(client);

  await repository.findByEmail(subscriber.email);
  await repository.create(subscriber.email);

  assert.deepEqual(calls, [
    {
      operation: "findUnique",
      input: { where: { email: subscriber.email } },
    },
    {
      operation: "create",
      input: { data: { email: subscriber.email } },
    },
  ]);
});

test("Prisma newsletter repository propagates unique-constraint errors", async () => {
  const uniqueError = Object.assign(new Error("Unique constraint failed"), {
    code: "P2002",
  });
  const client = {
    newsletter: {
      async findUnique() {
        return null;
      },
      async create() {
        throw uniqueError;
      },
    },
  } as unknown as typeof db;
  const repository = new PrismaNewsletterRepository(client);

  await assert.rejects(repository.create(subscriber.email), (error: unknown) => (
    error === uniqueError
  ));
});
