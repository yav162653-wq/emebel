import assert from "node:assert/strict";
import test from "node:test";
import type { PasswordHasher } from "../../packages/platform/src";
import type { UserRole } from "../../lib/api-zod/src";
import {
  InitialAdminCreateConflictError,
  initializeInitialAdmin,
  type InitialAdminStore,
} from "./initial-admin";

function createStore(
  seed: Array<{ id: number; username: string; role: UserRole }> = [],
) {
  const users = [...seed];
  const identities = new Map(
    seed
      .filter((user) => user.role === "admin")
      .map((user) => [`local:${user.username}`, user.id]),
  );
  const createdAccounts: string[] = [];
  const createdPasswordHashes: string[] = [];

  const store: InitialAdminStore = {
    async findUserByUsername(username) {
      return users.find((user) => user.username === username) ?? null;
    },
    async findIdentity(provider, providerId) {
      const userId = identities.get(`${provider}:${providerId}`);
      return userId === undefined ? null : { userId };
    },
    async createLocalAccount(input) {
      if (
        users.some((user) => user.username === input.username)
        || identities.has(`local:${input.username}`)
      ) {
        throw new InitialAdminCreateConflictError();
      }

      const user = {
        id: users.length + 1,
        username: input.username,
        role: input.role,
      };
      users.push(user);
      identities.set(`local:${input.username}`, user.id);
      createdAccounts.push(input.username);
      createdPasswordHashes.push(input.passwordHash);
      return user;
    },
  };

  return { store, users, identities, createdAccounts, createdPasswordHashes };
}

function createPasswordHasher() {
  const hashedValues: string[] = [];
  const passwordHasher: PasswordHasher = {
    async hash(value) {
      hashedValues.push(value);
      return `hashed:${value}`;
    },
    async verify() {
      return false;
    },
  };
  return { passwordHasher, hashedValues };
}

const config = {
  username: "Store.Owner",
  password: "a-strong-initial-owner-password",
  name: "Store Owner",
};

test("creates the configured admin without changing other administrator roles", async () => {
  const { store, users, createdAccounts } = createStore([
    { id: 1, username: "previous-admin", role: "admin" },
    { id: 2, username: "customer", role: "user" },
  ]);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  const result = await initializeInitialAdmin(config, store, passwordHasher);

  assert.deepEqual(result, { created: true });
  assert.deepEqual(createdAccounts, ["store.owner"]);
  assert.deepEqual(hashedValues, [config.password]);
  assert.deepEqual(
    users.map(({ username, role }) => ({ username, role })),
    [
      { username: "previous-admin", role: "admin" },
      { username: "customer", role: "user" },
      { username: "store.owner", role: "admin" },
    ],
  );
});

test("is a strict no-op for an existing owner and preserves all passwords and roles", async () => {
  const { store, users, createdAccounts } = createStore([
    { id: 1, username: "store.owner", role: "admin" },
    { id: 2, username: "previous-admin", role: "admin" },
  ]);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  const result = await initializeInitialAdmin(config, store, passwordHasher);

  assert.deepEqual(result, { created: false });
  assert.deepEqual(createdAccounts, []);
  assert.deepEqual(hashedValues, []);
  assert.deepEqual(users.map(({ role }) => role), ["admin", "admin"]);
});

test("refuses to promote an existing customer account", async () => {
  const { store, users } = createStore([
    { id: 1, username: "store.owner", role: "user" },
  ]);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  await assert.rejects(
    initializeInitialAdmin(config, store, passwordHasher),
    /non-admin account/,
  );

  assert.deepEqual(hashedValues, []);
  assert.equal(users[0].role, "user");
});

test("fails closed when the existing admin has no local identity", async () => {
  const { store, identities } = createStore([
    { id: 1, username: "store.owner", role: "admin" },
  ]);
  identities.delete("local:store.owner");
  const { passwordHasher, hashedValues } = createPasswordHasher();

  await assert.rejects(
    initializeInitialAdmin(config, store, passwordHasher),
    /does not have local password authentication/,
  );

  assert.deepEqual(hashedValues, []);
});

test("fails closed when the local identity belongs to a different account", async () => {
  const { store, identities } = createStore([
    { id: 1, username: "store.owner", role: "admin" },
    { id: 2, username: "another-user", role: "user" },
  ]);
  identities.set("local:store.owner", 2);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  await assert.rejects(
    initializeInitialAdmin(config, store, passwordHasher),
    /belongs to a different account/,
  );

  assert.deepEqual(hashedValues, []);
});

test("rejects a local identity already linked to another account", async () => {
  const { store, identities, users, createdAccounts } = createStore();
  identities.set("local:store.owner", 42);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  await assert.rejects(
    initializeInitialAdmin(config, store, passwordHasher),
    /linked to a different account/,
  );

  assert.deepEqual(users, []);
  assert.deepEqual(createdAccounts, []);
  assert.deepEqual(hashedValues, []);
});

test("treats a concurrent valid owner creation as an idempotent retry", async () => {
  const { store, users, createdAccounts, createdPasswordHashes } = createStore();
  const findUserByUsername = store.findUserByUsername.bind(store);
  let initialReads = 0;
  let releaseInitialReads: () => void = () => {};
  const bothInitialReads = new Promise<void>((resolve) => {
    releaseInitialReads = resolve;
  });
  store.findUserByUsername = async (username) => {
    if (initialReads < 2) {
      initialReads += 1;
      if (initialReads === 2) releaseInitialReads();
      await bothInitialReads;
      return null;
    }
    return findUserByUsername(username);
  };

  const { passwordHasher } = createPasswordHasher();
  const results = await Promise.all([
    initializeInitialAdmin(config, store, passwordHasher),
    initializeInitialAdmin(
      { ...config, password: "a-different-strong-owner-password" },
      store,
      passwordHasher,
    ),
  ]);

  assert.deepEqual(results.map(({ created }) => created).sort(), [false, true]);
  assert.equal(users.filter((user) => user.username === "store.owner").length, 1);
  assert.deepEqual(createdAccounts, ["store.owner"]);
  assert.equal(createdPasswordHashes.length, 1);
});

test("rejects passwords shorter than the bootstrap policy", async () => {
  const { store } = createStore();
  const { passwordHasher, hashedValues } = createPasswordHasher();

  await assert.rejects(
    initializeInitialAdmin({ ...config, password: "short" }, store, passwordHasher),
    /at least 16 characters/,
  );

  assert.deepEqual(hashedValues, []);
});
