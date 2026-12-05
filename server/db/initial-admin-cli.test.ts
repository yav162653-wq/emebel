import assert from "node:assert/strict";
import test from "node:test";
import type { PasswordHasher } from "../../packages/platform/src";
import {
  runInitialAdminCli,
  type InitialAdminCliDependencies,
} from "./initial-admin-cli";
import type { InitialAdminStore } from "./initial-admin";

const secretValue = "bootstrap-secret-that-must-not-be-logged";

function createDependencies(
  overrides: Partial<InitialAdminCliDependencies> = {},
) {
  const logEntries: string[] = [];
  let disconnectCount = 0;
  const store: InitialAdminStore = {
    async findUserByUsername() {
      return null;
    },
    async findIdentity() {
      return null;
    },
    async createLocalAccount(input) {
      return {
        id: 1,
        username: input.username,
        role: input.role,
      };
    },
  };
  const passwordHasher: PasswordHasher = {
    async hash(value) {
      return `hashed:${value}`;
    },
    async verify() {
      return false;
    },
  };
  const dependencies: InitialAdminCliDependencies = {
    environment: {
      DATABASE_URL: "postgresql://emebel_app:runtime-only@localhost/emebel",
      INITIAL_ADMIN_USERNAME: "store.owner",
      INITIAL_ADMIN_NAME: "Store Owner",
      INITIAL_ADMIN_PASSWORD_FILE: "secret-file",
    },
    async readSecretFile(path) {
      assert.equal(path, "secret-file");
      return `${secretValue}\n`;
    },
    async assertRuntimeDatabaseRole() {},
    store,
    passwordHasher,
    async disconnect() {
      disconnectCount += 1;
    },
    logInfo(bindings, message) {
      logEntries.push(JSON.stringify({ bindings, message }));
    },
    logError(bindings, message) {
      logEntries.push(JSON.stringify({ bindings, message }));
    },
    ...overrides,
  };

  return {
    dependencies,
    logEntries,
    getDisconnectCount: () => disconnectCount,
  };
}

test("runs bootstrap from a secret file and closes the database", async () => {
  const { dependencies, logEntries, getDisconnectCount } = createDependencies();
  let hashedPassword: string | undefined;
  dependencies.passwordHasher = {
    async hash(value) {
      hashedPassword = value;
      return "password-hash";
    },
    async verify() {
      return false;
    },
  };

  const exitCode = await runInitialAdminCli(dependencies);

  assert.equal(exitCode, 0);
  assert.equal(hashedPassword, secretValue);
  assert.equal(getDisconnectCount(), 1);
  assert.ok(logEntries.some((entry) => entry.includes('"created":true')));
  assert.ok(logEntries.every((entry) => !entry.includes(secretValue)));
});

test("returns a failure code when bootstrap configuration is incomplete", async () => {
  const { dependencies, logEntries, getDisconnectCount } = createDependencies();
  delete dependencies.environment.INITIAL_ADMIN_PASSWORD_FILE;
  let roleCheckCount = 0;
  dependencies.assertRuntimeDatabaseRole = async () => {
    roleCheckCount += 1;
  };

  const exitCode = await runInitialAdminCli(dependencies);

  assert.equal(exitCode, 1);
  assert.equal(roleCheckCount, 0);
  assert.equal(getDisconnectCount(), 1);
  assert.ok(logEntries.some((entry) => entry.includes("MISSING_PASSWORD_FILE")));
});

test("rejects plaintext password environment variables without logging their value", async () => {
  const { dependencies, logEntries, getDisconnectCount } = createDependencies();
  dependencies.environment.INITIAL_ADMIN_PASSWORD = secretValue;

  const exitCode = await runInitialAdminCli(dependencies);

  assert.equal(exitCode, 1);
  assert.equal(getDisconnectCount(), 1);
  assert.ok(logEntries.every((entry) => !entry.includes(secretValue)));
});

test("does not log database error messages that might contain credentials", async () => {
  const { dependencies, logEntries, getDisconnectCount } = createDependencies();
  dependencies.assertRuntimeDatabaseRole = async () => {
    throw new Error(secretValue);
  };

  const exitCode = await runInitialAdminCli(dependencies);

  assert.equal(exitCode, 1);
  assert.equal(getDisconnectCount(), 1);
  assert.ok(logEntries.every((entry) => !entry.includes(secretValue)));
  assert.ok(logEntries.some((entry) => entry.includes("database-role-check")));
});

test("does not log bootstrap failure details that might contain credentials", async () => {
  const { dependencies, logEntries, getDisconnectCount } = createDependencies();
  dependencies.store.findUserByUsername = async () => {
    throw new Error(secretValue);
  };

  const exitCode = await runInitialAdminCli(dependencies);

  assert.equal(exitCode, 1);
  assert.equal(getDisconnectCount(), 1);
  assert.ok(logEntries.every((entry) => !entry.includes(secretValue)));
  assert.ok(logEntries.some((entry) => entry.includes("owner-bootstrap")));
});

test("returns a failure code when database disconnect fails", async () => {
  const { dependencies, logEntries } = createDependencies();
  dependencies.disconnect = async () => {
    throw new Error(secretValue);
  };

  const exitCode = await runInitialAdminCli(dependencies);

  assert.equal(exitCode, 1);
  assert.ok(logEntries.every((entry) => !entry.includes(secretValue)));
  assert.ok(logEntries.some((entry) => entry.includes("disconnect failed")));
});
