import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import test from "node:test";
import { BcryptPasswordHasher } from "../modules/identity/infrastructure/bcrypt-password.hasher";
import { PrismaIdentityRepository } from "../modules/identity/infrastructure/prisma-identity.repository";
import {
  InitialAdminCreateConflictError,
  initializeInitialAdmin,
  type InitialAdminStore,
} from "./initial-admin";
import { db } from "./client";
import { assertIntegrationDatabaseConnection } from "../test-utils/integration-db";

function createStore(repository: PrismaIdentityRepository): InitialAdminStore {
  return {
    findUserByUsername: (username) => repository.findUserByUsername(username),
    async findIdentity(provider, providerId) {
      const identity = await repository.findIdentity(provider, providerId);
      return identity ? { userId: identity.userId } : null;
    },
    async createLocalAccount(input) {
      try {
        return await repository.createLocalAccount(input);
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError
          && error.code === "P2002"
        ) {
          throw new InitialAdminCreateConflictError();
        }
        throw error;
      }
    },
  };
}

function uniqueUsername(prefix: string): string {
  return `${prefix}-${randomUUID().replace(/-/g, "")}`;
}

test("parallel bootstrap attempts create exactly one owner", async () => {
  await assertIntegrationDatabaseConnection();
  const username = uniqueUsername("bootstrap-race");
  const repository = new PrismaIdentityRepository();
  const store = createStore(repository);
  const findUserByUsername = store.findUserByUsername.bind(store);
  let initialReads = 0;
  let releaseInitialReads: () => void = () => {};
  const bothInitialReads = new Promise<void>((resolve) => {
    releaseInitialReads = resolve;
  });
  store.findUserByUsername = async (value) => {
    if (initialReads < 2) {
      initialReads += 1;
      if (initialReads === 2) releaseInitialReads();
      await bothInitialReads;
    }
    return findUserByUsername(value);
  };

  try {
    const results = await Promise.all([
      initializeInitialAdmin(
        { username, name: "Integration Owner", password: "integration-owner-password-1" },
        store,
        new BcryptPasswordHasher(),
      ),
      initializeInitialAdmin(
        { username, name: "Integration Owner", password: "integration-owner-password-2" },
        store,
        new BcryptPasswordHasher(),
      ),
    ]);

    assert.deepEqual(results.map(({ created }) => created).sort(), [false, true]);
    const owner = await repository.findUserByUsername(username);
    assert.ok(owner);
    assert.equal(owner.role, "admin");
    const identity = await repository.findIdentity("local", username);
    assert.equal(identity?.userId, owner.id);
    assert.equal(await db.membership.count({ where: { userId: owner.id } }), 1);
  } finally {
    const owner = await db.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (owner) {
      await db.user.delete({ where: { id: owner.id } });
      await db.organization.deleteMany({ where: { slug: `workspace-${owner.id}` } });
    }
  }
});

test("failed local identity creation rolls back the complete owner transaction", async () => {
  await assertIntegrationDatabaseConnection();
  const username = uniqueUsername("bootstrap-rollback");
  const suffix = randomUUID().replace(/-/g, "");
  const workspaceName = `Rollback Owner ${suffix}`;
  const functionName = `initial_admin_rollback_${suffix}`;
  const triggerName = `initial_admin_rollback_${suffix}`;
  const repository = new PrismaIdentityRepository();
  const store = createStore(repository);

  await db.$executeRawUnsafe(`
    CREATE FUNCTION public.${functionName}() RETURNS trigger
    LANGUAGE plpgsql AS $body$
    BEGIN
      IF NEW."name" = '${workspaceName}' THEN
        RAISE EXCEPTION 'intentional initial-admin integration failure';
      END IF;
      RETURN NEW;
    END
    $body$;
  `);
  await db.$executeRawUnsafe(`
    CREATE TRIGGER ${triggerName}
    BEFORE INSERT ON public.organizations
    FOR EACH ROW EXECUTE FUNCTION public.${functionName}();
  `);

  try {
    await assert.rejects(
      initializeInitialAdmin(
        { username, name: workspaceName, password: "integration-owner-password" },
        store,
        new BcryptPasswordHasher(),
      ),
    );
    assert.equal(await db.user.count({ where: { username } }), 0);
    assert.equal(
      await db.identity.count({ where: { provider: "local", providerUserId: username } }),
      0,
    );
  } finally {
    await db.$executeRawUnsafe(
      `DROP TRIGGER IF EXISTS ${triggerName} ON public.organizations`,
    );
    await db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
    const owner = await db.user.findUnique({
      where: { username },
      select: { id: true },
    });
    if (owner) {
      await db.user.delete({ where: { id: owner.id } });
      await db.organization.deleteMany({ where: { slug: `workspace-${owner.id}` } });
    }
  }
});
