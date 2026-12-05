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

export interface InitialAdminStore {
  findUserByUsername(username: string): Promise<InitialAdminUser | null>;
  findIdentity(provider: string, providerId: string): Promise<unknown | null>;
  createLocalAccount(input: {
    username: string;
    name: string;
    email: null;
    passwordHash: string;
    role: "admin";
  }): Promise<InitialAdminUser>;
  demoteOtherAdmins(ownerUsername: string): Promise<number>;
}

export async function initializeInitialAdmin(
  config: InitialAdminConfiguration | undefined,
  store: InitialAdminStore,
  passwordHasher: PasswordHasher,
): Promise<{ created: boolean; demoted: number }> {
  if (!config) return { created: false, demoted: 0 };

  const username = normalizeUsername(config.username);
  const existingUser = await store.findUserByUsername(username);

  if (existingUser) {
    if (existingUser.role !== "admin") {
      throw new Error("Initial admin username already belongs to a non-admin account");
    }
    if (!(await store.findIdentity(LOCAL_PROVIDER, username))) {
      throw new Error("Initial admin account does not have local password authentication");
    }
  } else {
    const passwordHash = await passwordHasher.hash(config.password);
    await store.createLocalAccount({
      username,
      name: config.name.trim(),
      email: null,
      passwordHash,
      role: "admin",
    });
  }

  const demoted = await store.demoteOtherAdmins(username);
  return { created: !existingUser, demoted };
}
