import assert from "node:assert/strict";
import test from "node:test";
import { PrismaHealthRepository } from "./prisma-health.repository";

test("Prisma health repository runs its database probe", async () => {
  let probeCalls = 0;
  const repository = new PrismaHealthRepository(async () => {
    probeCalls += 1;
    return [];
  });

  await repository.checkDatabase();

  assert.equal(probeCalls, 1);
});

test("Prisma health repository propagates probe failures", async () => {
  const expectedError = new Error("database unavailable");
  const repository = new PrismaHealthRepository(async () => {
    throw expectedError;
  });

  await assert.rejects(repository.checkDatabase(), (error) => error === expectedError);
});
