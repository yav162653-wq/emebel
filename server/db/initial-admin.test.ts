import assert from "node:assert/strict";
import test from "node:test";
import type { PasswordHasher } from "../../packages/platform/src";
import type { UserRole } from "../../lib/api-zod/src";
import {
  initializeInitialAdmin,
  type InitialAdminStore,
} from "./initial-admin";

function createStore(
  seed: Array<{ id: number; username: string; role: UserRole }> = [],
) {
  const users = [...seed];
  const identities = new Set(
    seed.filter((user) => user.role === "admin").map((user) => user.username),
  );
  const createdAccounts: string[] = [];

  const store: InitialAdminStore = {
    async findUserByUsername(username) {
      return users.find((user) => user.username === username) ?? null;
    },
    async findIdentity(_provider, providerId) {
      return identities.has(providerId) ? { providerId } : null;
    },
    async createLocalAccount(input) {
      const user = {
        id: users.length + 1,
        username: input.username,
        role: input.role,
      };
      users.push(user);
      identities.add(input.username);
      createdAccounts.push(input.username);
      return user;
    },
    async demoteOtherAdmins(ownerUsername) {
      let count = 0;
      for (const user of users) {
        if (user.role === "admin" && user.username !== ownerUsername) {
          user.role = "user";
          count += 1;
        }
      }
      return count;
    },
  };

  return { store, users, createdAccounts };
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

test("creates the configured admin and demotes other admins", async () => {
  const { store, users, createdAccounts } = createStore([
    { id: 1, username: "previous-admin", role: "admin" },
    { id: 2, username: "customer", role: "user" },
  ]);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  const result = await initializeInitialAdmin(config, store, passwordHasher);

  assert.deepEqual(result, { created: true, demoted: 1 });
  assert.deepEqual(createdAccounts, ["store.owner"]);
  assert.deepEqual(hashedValues, [config.password]);
  assert.deepEqual(
    users.map(({ username, role }) => ({ username, role })),
    [
      { username: "previous-admin", role: "user" },
      { username: "customer", role: "user" },
      { username: "store.owner", role: "admin" },
    ],
  );
});

test("keeps an existing configured admin password unchanged", async () => {
  const { store, createdAccounts } = createStore([
    { id: 1, username: "store.owner", role: "admin" },
    { id: 2, username: "previous-admin", role: "admin" },
  ]);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  const result = await initializeInitialAdmin(config, store, passwordHasher);

  assert.deepEqual(result, { created: false, demoted: 1 });
  assert.deepEqual(createdAccounts, []);
  assert.deepEqual(hashedValues, []);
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

test("does nothing when no initial admin config is supplied", async () => {
  const { store, users } = createStore([
    { id: 1, username: "previous-admin", role: "admin" },
  ]);
  const { passwordHasher, hashedValues } = createPasswordHasher();

  const result = await initializeInitialAdmin(undefined, store, passwordHasher);

  assert.deepEqual(result, { created: false, demoted: 0 });
  assert.deepEqual(hashedValues, []);
  assert.equal(users[0].role, "admin");
});
