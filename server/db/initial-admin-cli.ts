import { readFile } from "node:fs/promises";
import { Prisma } from "@prisma/client";
import { identityProviderSchema } from "../../lib/api-zod/src";
import type { PasswordHasher } from "../../packages/platform/src";
import { logger } from "../config/logger";
import { BcryptPasswordHasher } from "../modules/identity/infrastructure/bcrypt-password.hasher";
import { PrismaIdentityRepository } from "../modules/identity/infrastructure/prisma-identity.repository";
import { normalizeUsername } from "../modules/identity/domain/identity";
import {
  InitialAdminBootstrapError,
  InitialAdminCreateConflictError,
  initializeInitialAdmin,
  type InitialAdminConfiguration,
  type InitialAdminStore,
} from "./initial-admin";
import { assertRuntimeDatabaseRole, db } from "./client";

type CliErrorCode =
  | "MISSING_DATABASE_URL"
  | "MISSING_USERNAME"
  | "INVALID_USERNAME"
  | "MISSING_NAME"
  | "MISSING_PASSWORD_FILE"
  | "PLAINTEXT_PASSWORD_FORBIDDEN"
  | "PASSWORD_FILE_UNREADABLE";

class InitialAdminCliError extends Error {
  constructor(
    readonly code: CliErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "InitialAdminCliError";
  }
}

export interface InitialAdminCliDependencies {
  environment: NodeJS.ProcessEnv;
  readSecretFile(path: string): Promise<string>;
  assertRuntimeDatabaseRole(): Promise<void>;
  store: InitialAdminStore;
  passwordHasher: PasswordHasher;
  disconnect(): Promise<void>;
  logInfo(bindings: Record<string, unknown>, message: string): void;
  logError(bindings: Record<string, unknown>, message: string): void;
}

function requiredValue(
  value: string | undefined,
  code: CliErrorCode,
  message: string,
): string {
  const normalized = value?.trim();
  if (!normalized) throw new InitialAdminCliError(code, message);
  return normalized;
}

function removeFinalLineEnding(secret: string): string {
  if (secret.endsWith("\r\n")) return secret.slice(0, -2);
  if (secret.endsWith("\n")) return secret.slice(0, -1);
  return secret;
}

async function loadConfiguration(
  environment: NodeJS.ProcessEnv,
  readSecretFile: (path: string) => Promise<string>,
): Promise<InitialAdminConfiguration> {
  requiredValue(
    environment.DATABASE_URL,
    "MISSING_DATABASE_URL",
    "DATABASE_URL is required for the bootstrap job",
  );
  const username = requiredValue(
    environment.INITIAL_ADMIN_USERNAME,
    "MISSING_USERNAME",
    "INITIAL_ADMIN_USERNAME is required for the bootstrap job",
  );
  const name = requiredValue(
    environment.INITIAL_ADMIN_NAME,
    "MISSING_NAME",
    "INITIAL_ADMIN_NAME is required for the bootstrap job",
  );
  const passwordFile = requiredValue(
    environment.INITIAL_ADMIN_PASSWORD_FILE,
    "MISSING_PASSWORD_FILE",
    "INITIAL_ADMIN_PASSWORD_FILE is required for the bootstrap job",
  );

  if (environment.INITIAL_ADMIN_PASSWORD !== undefined) {
    throw new InitialAdminCliError(
      "PLAINTEXT_PASSWORD_FORBIDDEN",
      "Use INITIAL_ADMIN_PASSWORD_FILE; plaintext password environment variables are forbidden",
    );
  }

  try {
    normalizeUsername(username);
  } catch {
    throw new InitialAdminCliError("INVALID_USERNAME", "Initial admin username is invalid");
  }

  let secret: string;
  try {
    secret = removeFinalLineEnding(await readSecretFile(passwordFile));
  } catch {
    throw new InitialAdminCliError(
      "PASSWORD_FILE_UNREADABLE",
      "The initial admin password file could not be read",
    );
  }

  if (secret.length < 16) {
    throw new InitialAdminBootstrapError(
      "INVALID_PASSWORD",
      "Initial admin password must be at least 16 characters",
    );
  }

  return { username, name, password: secret };
}

function createDefaultDependencies(): InitialAdminCliDependencies {
  const identityRepository = new PrismaIdentityRepository();
  const store: InitialAdminStore = {
    findUserByUsername: (username) => identityRepository.findUserByUsername(username),
    async findIdentity(provider, providerId) {
      const identity = await identityRepository.findIdentity(
        identityProviderSchema.parse(provider),
        providerId,
      );
      return identity ? { userId: identity.userId } : null;
    },
    async createLocalAccount(input) {
      try {
        return await identityRepository.createLocalAccount(input);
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

  return {
    environment: process.env,
    readSecretFile: (path) => readFile(path, "utf8"),
    assertRuntimeDatabaseRole,
    store,
    passwordHasher: new BcryptPasswordHasher(),
    disconnect: () => db.$disconnect(),
    logInfo: (bindings, message) => logger.info(bindings, message),
    logError: (bindings, message) => logger.error(bindings, message),
  };
}

function logFailure(
  error: unknown,
  dependencies: InitialAdminCliDependencies,
  stage: string,
): void {
  if (error instanceof InitialAdminCliError || error instanceof InitialAdminBootstrapError) {
    dependencies.logError({ code: error.code, stage }, error.message);
    return;
  }
  if (error instanceof InitialAdminCreateConflictError) {
    dependencies.logError(
      { code: "CREATE_CONFLICT", stage },
      "A concurrent bootstrap encountered an account conflict; no account was overwritten",
    );
    return;
  }

  dependencies.logError(
    { errorType: error instanceof Error ? error.constructor.name : "unknown", stage },
    "Initial admin bootstrap failed unexpectedly; no secret values were logged",
  );
}

export async function runInitialAdminCli(
  dependencies: InitialAdminCliDependencies = createDefaultDependencies(),
): Promise<number> {
  let exitCode = 1;
  let stage = "configuration";

  try {
    const config = await loadConfiguration(
      dependencies.environment,
      dependencies.readSecretFile,
    );
    stage = "database-role-check";
    await dependencies.assertRuntimeDatabaseRole();
    stage = "owner-bootstrap";
    const result = await initializeInitialAdmin(
      config,
      dependencies.store,
      dependencies.passwordHasher,
    );
    dependencies.logInfo(
      { created: result.created },
      "Initial owner bootstrap completed",
    );
    exitCode = 0;
  } catch (error) {
    logFailure(error, dependencies, stage);
  } finally {
    try {
      await dependencies.disconnect();
    } catch (error) {
      dependencies.logError(
        { errorType: error instanceof Error ? error.constructor.name : "unknown" },
        "Bootstrap database disconnect failed",
      );
      exitCode = 1;
    }
  }

  return exitCode;
}
