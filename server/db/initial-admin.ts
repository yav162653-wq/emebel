import type { PasswordHasher } from "../../packages/platform/src";
import type { UserRole } from "../../lib/api-zod/src";
import { LOCAL_PROVIDER, normalizeUsername } from "../modules/identity/domain/identity";

export interface InitialAdminConfiguration {
  username: string;
  password: string;
  name: string;
}

interface InitialAdminUser {
  id: number;
  username: string | null;
  role: UserRole;
}

export type InitialAdminBootstrapErrorCode =
  | "INVALID_PASSWORD"
  | "INVALID_NAME"
  | "USERNAME_CONFLICT"
  | "LOCAL_AUTH_MISSING"
  | "IDENTITY_OWNER_MISMATCH"
  | "IDENTITY_LINKED_ELSEWHERE";

export class InitialAdminBootstrapError extends Error {
  constructor(
    readonly code: InitialAdminBootstrapErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "InitialAdminBootstrapError";
  }
}

export class InitialAdminCreateConflictError extends Error {
  constructor() {
    super("Initial admin account already exists");
    this.name = "InitialAdminCreateConflictError";
  }
}

export interface InitialAdminStore {
  findUserByUsername(username: string): Promise<InitialAdminUser | null>;
  findIdentity(provider: string, providerId: string): Promise<{ userId: number } | null>;
  createLocalAccount(input: {
    username: string;
    name: string;
    email: null;
    passwordHash: string;
    role: "admin";
  }): Promise<InitialAdminUser>;
}

async function assertExistingOwner(
  user: InitialAdminUser,
  username: string,
  store: InitialAdminStore,
): Promise<void> {
  if (user.role !== "admin") {
    throw new InitialAdminBootstrapError(
      "USERNAME_CONFLICT",
      "Initial admin username already belongs to a non-admin account",
    );
  }

  const identity = await store.findIdentity(LOCAL_PROVIDER, username);
  if (!identity) {
    throw new InitialAdminBootstrapError(
      "LOCAL_AUTH_MISSING",
      "Initial admin account does not have local password authentication",
    );
  }
  if (identity.userId !== user.id) {
    throw new InitialAdminBootstrapError(
      "IDENTITY_OWNER_MISMATCH",
      "Initial admin local identity belongs to a different account",
    );
  }
}

export async function initializeInitialAdmin(
  config: InitialAdminConfiguration,
  store: InitialAdminStore,
  passwordHasher: PasswordHasher,
): Promise<{ created: boolean }> {
  if (config.password.length < 16) {
    throw new InitialAdminBootstrapError(
      "INVALID_PASSWORD",
      "Initial admin password must be at least 16 characters",
    );
  }
  if (!config.name.trim()) {
    throw new InitialAdminBootstrapError("INVALID_NAME", "Initial admin name is required");
  }

  const username = normalizeUsername(config.username);
  const existingUser = await store.findUserByUsername(username);
  if (existingUser) {
    await assertExistingOwner(existingUser, username, store);
    return { created: false };
  }

  if (await store.findIdentity(LOCAL_PROVIDER, username)) {
    throw new InitialAdminBootstrapError(
      "IDENTITY_LINKED_ELSEWHERE",
      "Initial admin local identity is linked to a different account",
    );
  }

  const passwordHash = await passwordHasher.hash(config.password);
  try {
    await store.createLocalAccount({
      username,
      name: config.name.trim(),
      email: null,
      passwordHash,
      role: "admin",
    });
    return { created: true };
  } catch (error) {
    if (!(error instanceof InitialAdminCreateConflictError)) throw error;

    const concurrentUser = await store.findUserByUsername(username);
    if (!concurrentUser) throw error;

    await assertExistingOwner(concurrentUser, username, store);
    return { created: false };
  }
}
