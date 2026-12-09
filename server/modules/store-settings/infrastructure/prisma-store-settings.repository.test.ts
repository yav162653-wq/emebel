import assert from "node:assert/strict";
import test from "node:test";
import { db } from "../../../db/client";
import { PrismaStoreSettingsRepository } from "./prisma-store-settings.repository";

test("store setup counts only active products", async () => {
  let countInput: unknown;
  const client = {
    product: {
      async count(input: unknown) {
        countInput = input;
        return 0;
      },
    },
  } as unknown as typeof db;
  const repository = new PrismaStoreSettingsRepository(client);

  assert.equal(await repository.countProducts(), 0);
  assert.deepEqual(countInput, { where: { archivedAt: null } });
});
