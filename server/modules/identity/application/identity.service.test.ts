import assert from "node:assert/strict";
import test from "node:test";
import { DomainError } from "../../../../packages/kernel/src";
import type { AccountLinkingPolicy } from "../../../../packages/contracts/src";
import type { ExternalIdentityProfile } from "../../../../packages/contracts/src";
import type {
  EmailMessage,
  EmailSender,
  OneTimeTokenService,
  PasswordHasher,
} from "../../../../packages/platform/src";
import { IdentityService } from "./identity.service";
import { ResendEmailSender } from "../infrastructure/resend-email.sender";
import type {
  IdentityAccount,
  IdentityRepository,
  StoredAuthToken,
  StoredIdentity,
  StoredIdentityLinkRequest,
} from "../domain/identity.repository";

class FakeRepository implements IdentityRepository {
  accounts = new Map<number, IdentityAccount>();
  identities: Array<StoredIdentity & { credentials: Record<string, unknown> }> = [];
  passwordHashes = new Map<string, string>();
  tokens: Array<StoredAuthToken & { tokenHash: string; consumedAt?: Date }> = [];
  linkRequests: Array<StoredIdentityLinkRequest & {
    tokenHash: string;
    confirmedAt: Date | null;
  }> = [];
  linkAudit: Array<{
    action: "IdentityLinkRequested" | "IdentityLinkFailed";
    userId: number;
    provider?: "telegram_otp" | "sms_otp";
    stage?: "request" | "verify";
    errorCode?: string;
  }> = [];
  private nextUserId = 1;
  private nextIdentityId = 1;

  seedAccount(input: {
    username?: string | null;
    name: string;
    email?: string | null;
    emailVerified?: boolean;
    role?: IdentityAccount["role"];
    isActive?: boolean;
  }): IdentityAccount {
    const id = this.nextUserId++;
    const account = this.account({
      id,
      username: input.username ?? null,
      name: input.name,
      email: input.email ?? null,
      emailVerifiedAt: input.emailVerified === false
        ? null
        : new Date("2026-01-01T00:00:00Z"),
      role: input.role ?? "user",
      isActive: input.isActive ?? true,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      memberships: [],
    });
    this.accounts.set(id, account);
    return account;
  }

  private account(data: IdentityAccount): IdentityAccount {
    return structuredClone(data);
  }

  async findUserById(id: number) {
    const user = this.accounts.get(id);
    return user ? this.account(user) : null;
  }

  async findUserByUsername(username: string) {
    const user = [...this.accounts.values()].find((item) => item.username === username);
    return user ? this.account(user) : null;
  }

  async findUserByEmail(email: string) {
    const user = [...this.accounts.values()].find((item) => item.email === email);
    return user ? this.account(user) : null;
  }

  async findIdentity(provider: string, providerId: string) {
    const identity = this.identities.find(
      (item) => item.provider === provider && item.providerId === providerId,
    );
    return identity ? this.publicIdentity(identity) : null;
  }

  async findIdentityForUser(userId: number, provider: string) {
    const identity = this.identities.find(
      (item) => item.userId === userId && item.provider === provider,
    );
    return identity ? this.publicIdentity(identity) : null;
  }

  async findLocalPasswordHash(username: string) {
    return this.passwordHashes.get(username) ?? null;
  }

  async updateLocalPasswordHash(username: string, passwordHash: string) {
    if (!this.passwordHashes.has(username)) throw new Error("Local identity not found");
    this.passwordHashes.set(username, passwordHash);
  }

  async ensurePersonalWorkspace(userId: number) {
    const account = this.accounts.get(userId);
    if (!account || account.memberships.length > 0) return;
    account.memberships = [{
      id: `membership-${userId}`,
      organizationId: `organization-${userId}`,
      organizationName: `${account.name}'s Workspace`,
      organizationSlug: `workspace-${userId}`,
      plan: "free",
      role: "owner",
      status: "active",
    }];
  }

  async createLocalAccount(input: {
    username: string;
    name: string;
    email: string | null;
    passwordHash: string;
    role?: IdentityAccount["role"];
  }) {
    const account = this.seedAccount({
      username: input.username,
      name: input.name,
      email: input.email,
      emailVerified: false,
      role: input.role,
    });
    this.passwordHashes.set(input.username, input.passwordHash);
    this.identities.push({
      ...this.newIdentity(account.id, "local", input.username),
      credentials: { hash: input.passwordHash },
    });
    await this.ensurePersonalWorkspace(account.id);
    return this.account(account);
  }

  async createEmailAccount(input: { email: string }) {
    const account = this.seedAccount({
      name: input.email.split("@")[0] || "Member",
      email: input.email,
      emailVerified: true,
    });
    this.identities.push({
      ...this.newIdentity(account.id, "email", input.email, new Date("2026-01-01T00:00:00Z")),
      credentials: {},
    });
    await this.ensurePersonalWorkspace(account.id);
    return this.account(account);
  }

  async createOtpAccount(input: {
    provider: "telegram_otp" | "sms_otp";
    providerId: string;
    name: string;
  }) {
    const account = this.seedAccount({ name: input.name });
    this.identities.push({
      ...this.newIdentity(
        account.id,
        input.provider,
        input.providerId,
        new Date("2026-01-01T00:00:00Z"),
      ),
      credentials: {},
    });
    await this.ensurePersonalWorkspace(account.id);
    return this.account(account);
  }

  async createExternalAccount(input: {
    provider: "google" | "github" | "telegram";
    providerId: string;
    name: string;
    email: string | null;
    emailVerified: boolean;
    credentials: Record<string, unknown>;
  }) {
    const account = this.seedAccount({
      name: input.name,
      email: input.email,
      emailVerified: input.emailVerified,
    });
    this.identities.push({
      ...this.newIdentity(
        account.id,
        input.provider,
        input.providerId,
        new Date("2026-01-01T00:00:00Z"),
      ),
      credentials: input.credentials,
    });
    await this.ensurePersonalWorkspace(account.id);
    return this.account(account);
  }

  async addIdentity(input: {
    userId: number;
    provider: string;
    providerId: string;
    credentials?: Record<string, unknown>;
    verifiedEmail?: string;
    verifiedAt?: Date | null;
  }) {
    if (await this.findIdentity(input.provider, input.providerId)) {
      throw new Error("duplicate identity");
    }
    const identity = {
      ...this.newIdentity(input.userId, input.provider, input.providerId, input.verifiedAt ?? null),
      credentials: input.credentials ?? {},
    };
    this.identities.push(identity);
    if (input.verifiedEmail) {
      const account = this.accounts.get(input.userId);
      assert.ok(account);
      account.email = input.verifiedEmail;
      account.emailVerifiedAt = input.verifiedAt ?? new Date();
    }
    return this.publicIdentity(identity);
  }

  async removeIdentity(userId: number, identityId: number) {
    const index = this.identities.findIndex(
      (identity) => identity.id === identityId && identity.userId === userId,
    );
    if (index < 0) throw new DomainError("IDENTITY_NOT_FOUND", "Identity not found");
    const targetIdentity = this.identities[index];
    const identityCount = this.identities.filter((item) => item.userId === userId).length;
    const verifiedIdentityCount = this.identities.filter(
      (item) => item.userId === userId && item.verifiedAt,
    ).length;
    if (
      identityCount <= 1
      || (targetIdentity.verifiedAt && verifiedIdentityCount <= 1)
    ) {
      throw new DomainError("LAST_IDENTITY", "Cannot remove the user's last identity");
    }
    const [identity] = this.identities.splice(index, 1);
    return this.publicIdentity(identity);
  }

  async createIdentityLinkRequest(input: {
    userId: number;
    provider: "telegram_otp" | "sms_otp";
    providerId: string;
    challengeId: string;
    tokenHash: string;
    expiresAt: Date;
  }) {
    this.linkRequests.push({
      userId: input.userId,
      provider: input.provider,
      providerId: input.providerId,
      challengeId: input.challengeId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      confirmedAt: null,
    });
    this.linkAudit.push({
      action: "IdentityLinkRequested",
      userId: input.userId,
      provider: input.provider,
    });
  }

  async recordIdentityLinkFailure(input: {
    userId: number;
    provider?: "telegram_otp" | "sms_otp";
    stage: "request" | "verify";
    errorCode: string;
  }) {
    this.linkAudit.push({
      action: "IdentityLinkFailed",
      userId: input.userId,
      provider: input.provider,
      stage: input.stage,
      errorCode: input.errorCode,
    });
  }

  async findIdentityLinkRequest(userId: number, tokenHash: string, now: Date) {
    const request = this.linkRequests.find(
      (item) => item.userId === userId
        && item.tokenHash === tokenHash
        && !item.confirmedAt
        && item.expiresAt > now,
    );
    if (!request) return null;
    const { userId: ownerId, provider, providerId, challengeId, expiresAt } = request;
    return {
      userId: ownerId,
      provider,
      providerId,
      challengeId,
      expiresAt,
    };
  }

  async confirmIdentityLink(input: {
    userId: number;
    provider: "telegram_otp" | "sms_otp";
    providerId: string;
    challengeId: string;
    tokenHash: string;
    now: Date;
  }) {
    const request = this.linkRequests.find(
      (item) => item.userId === input.userId
        && item.tokenHash === input.tokenHash
        && item.challengeId === input.challengeId
        && item.provider === input.provider
        && item.providerId === input.providerId
        && !item.confirmedAt
        && item.expiresAt > input.now,
    );
    if (!request) return null;
    if (await this.findIdentity(input.provider, input.providerId)) {
      throw new DomainError("IDENTITY_ALREADY_LINKED", "Identity already linked");
    }

    const identity = {
      ...this.newIdentity(input.userId, input.provider, input.providerId, input.now),
      credentials: {},
    };
    request.confirmedAt = input.now;
    this.identities.push(identity);
    return this.publicIdentity(identity);
  }

  async touchIdentity(id: number, credentials?: Record<string, unknown>) {
    const identity = this.identities.find((item) => item.id === id);
    if (!identity) return;
    identity.lastUsedAt = new Date();
    if (credentials) identity.credentials = credentials;
  }

  async updateProfile(id: number, input: { name?: string; email?: string }) {
    const account = this.accounts.get(id);
    assert.ok(account);
    Object.assign(account, input);
    if (input.email !== undefined) account.emailVerifiedAt = null;
    return this.account(account);
  }

  async markEmailVerified(id: number, email: string) {
    const account = this.accounts.get(id);
    assert.ok(account);
    account.email = email;
    account.emailVerifiedAt = new Date("2026-02-01T00:00:00Z");
    return this.account(account);
  }

  async listIdentities(userId: number) {
    return this.identities
      .filter((identity) => identity.userId === userId)
      .map((identity) => this.publicIdentity(identity));
  }

  async createAuthToken(input: {
    userId: number | null;
    email: string | null;
    type: string;
    tokenHash: string;
    expiresAt: Date;
  }) {
    this.tokens = this.tokens.filter(
      (token) => token.email !== input.email || token.type !== input.type || token.consumedAt,
    );
    this.tokens.push({ ...input, id: `token-${this.tokens.length + 1}` });
  }

  async consumeAuthToken(tokenHash: string, type: string, now: Date) {
    const token = this.tokens.find(
      (item) =>
        item.tokenHash === tokenHash &&
        item.type === type &&
        !item.consumedAt &&
        item.expiresAt > now,
    );
    if (!token) return null;
    token.consumedAt = now;
    return {
      id: token.id,
      userId: token.userId,
      email: token.email,
      type: token.type,
      expiresAt: token.expiresAt,
    };
  }

  private newIdentity(
    userId: number,
    provider: string,
    providerId: string,
    verifiedAt: Date | null = null,
  ): StoredIdentity {
    return {
      id: this.nextIdentityId++,
      userId,
      provider,
      providerId,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      lastUsedAt: null,
      verifiedAt,
    };
  }

  private publicIdentity(
    identity: StoredIdentity & { credentials: Record<string, unknown> },
  ): StoredIdentity {
    const { id, userId, provider, providerId, createdAt, lastUsedAt, verifiedAt } = identity;
    return { id, userId, provider, providerId, createdAt, lastUsedAt, verifiedAt };
  }
}

class FakeTokenService implements OneTimeTokenService {
  private sequence = 0;

  issue() {
    const raw = `test-one-time-token-${String(++this.sequence).padStart(20, "0")}`;
    return { raw, hash: this.hash(raw) };
  }

  hash(raw: string) {
    return `sha256:${raw}`;
  }
}

class FakeEmailSender implements EmailSender {
  messages: EmailMessage[] = [];
  async send(message: EmailMessage) {
    this.messages.push(message);
  }
}

function createService(
  repository = new FakeRepository(),
  accountLinkingPolicy: AccountLinkingPolicy = "manual",
  permissionsForRole: (role: IdentityAccount["role"]) => Promise<string[]> = async () => [],
) {
  const emails = new FakeEmailSender();
  const passwordHasher: PasswordHasher = {
    hash: async (value) => `hashed:${value}`,
    verify: async (value, hash) => hash === `hashed:${value}`,
  };
  const service = new IdentityService({
    repository,
    passwordHasher,
    tokenService: new FakeTokenService(),
    emailSender: emails,
    appOrigin: "https://space.example",
    magicLinkTtlMs: 15 * 60 * 1000,
    clock: { now: () => new Date("2026-02-01T00:00:00Z") },
    permissionsForRole,
    accountLinkingPolicy,
  });
  return { service, repository, emails };
}

test("OTP sign-in creates one verified identity and reuses its global user", async () => {
  const { service, repository } = createService();
  const created = await service.signInOtp("sms_otp", "  +99890@EXAMPLE.TEST ", "New Member");

  assert.equal(created.name, "New Member");
  assert.equal(created.role, "user");
  assert.equal(created.workspaces.length, 1);
  assert.equal(repository.identities[0].provider, "sms_otp");
  assert.equal(repository.identities[0].providerId, "+99890@example.test");
  assert.equal(await service.hasOtpIdentity("sms_otp", "+99890@example.test"), true);

  const signedIn = await service.signInOtp("sms_otp", "+99890@example.test");
  assert.equal(signedIn.id, created.id);
  assert.equal(repository.accounts.size, 1);
});

test("OTP sign-in requires a name only when provisioning a new user", async () => {
  const { service } = createService();
  await assert.rejects(
    service.signInOtp("telegram_otp", "@new_member"),
    (error: unknown) => error instanceof DomainError && error.code === "OTP_NAME_REQUIRED",
  );
});

test("register normalizes identity and returns one SaaS workspace", async () => {
  const { service } = createService();
  const user = await service.register({
    username: "  Space.User ",
    password: "long-enough-password",
    name: "Space User",
    email: " SPACE@EXAMPLE.COM ",
  });

  assert.equal(user.username, "space.user");
  assert.equal(user.email, "space@example.com");
  assert.equal(user.workspaces.length, 1);
  assert.equal(user.workspaces[0].role, "owner");
  assert.equal(user.emailVerified, false);
});

test("magic link creates an email identity and cannot be replayed", async () => {
  const { service, repository, emails } = createService();
  await service.requestMagicLink("New.Member@example.com");
  assert.equal(emails.messages.length, 1);
  assert.equal(emails.messages[0].to, "new.member@example.com");
  assert.equal(repository.tokens.length, 1);
  assert.notEqual(repository.tokens[0].tokenHash, emails.messages[0].text);
  assert.match(emails.messages[0].text, /#token=/);

  const rawToken = new URL(emails.messages[0].text).hash.slice("#token=".length);
  const user = await service.consumeMagicLink(rawToken);
  assert.equal(user.email, "new.member@example.com");
  assert.equal(user.emailVerified, true);
  assert.equal(user.workspaces.length, 1);
  assert.equal((await service.listIdentities(user.id))[0].provider, "email");

  await assert.rejects(
    () => service.consumeMagicLink(rawToken),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_AUTH_TOKEN",
  );
});

test("password login checks the stored credential and returns a stable user", async () => {
  const { service } = createService();
  await service.register({ username: "member-1", password: "strong-password", name: "Member" });

  await assert.rejects(
    () => service.login("member-1", "wrong-password"),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_CREDENTIALS",
  );
  const user = await service.login("MEMBER-1", "strong-password");
  assert.equal(user.username, "member-1");
  assert.equal(user.workspaces.length, 1);
});

test("identity recovery step-up accepts only the active admin's local password", async () => {
  const repository = new FakeRepository();
  const admin = repository.seedAccount({
    username: "admin-recovery",
    name: "Recovery Admin",
    role: "admin",
  });
  const member = repository.seedAccount({
    username: "member-recovery",
    name: "Recovery Member",
    role: "user",
  });
  repository.passwordHashes.set("admin-recovery", "hashed:admin-password");
  repository.passwordHashes.set("member-recovery", "hashed:member-password");
  const { service } = createService(repository);

  assert.equal(await service.verifyAdminPasswordForUser(admin.id, "admin-password"), true);
  assert.equal(await service.verifyAdminPasswordForUser(admin.id, "incorrect"), false);
  assert.equal(await service.verifyAdminPasswordForUser(member.id, "member-password"), false);
});

test("inactive accounts cannot sign in or be resolved as the current user", async () => {
  const repository = new FakeRepository();
  const inactive = repository.seedAccount({
    username: "inactive-member",
    name: "Inactive Member",
    isActive: false,
  });
  repository.passwordHashes.set("inactive-member", "hashed:correct-password");
  const { service } = createService(repository);

  await assert.rejects(
    () => service.login("inactive-member", "correct-password"),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_CREDENTIALS",
  );
  assert.equal(await service.getById(inactive.id), null);
});

test("password changes verify the current password and replace the local credential", async () => {
  const { service } = createService();
  const user = await service.register({
    username: "member-password",
    password: "original-password",
    name: "Member",
  });

  await assert.rejects(
    () => service.changePassword(user.id, "incorrect-password", "replacement-password"),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_CREDENTIALS",
  );
  await service.changePassword(user.id, "original-password", "replacement-password");

  await assert.rejects(
    () => service.login("member-password", "original-password"),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_CREDENTIALS",
  );
  assert.equal((await service.login("member-password", "replacement-password")).id, user.id);
});

test("external sign-in requires explicit linking for an existing account", async () => {
  const repository = new FakeRepository();
  const verified = repository.seedAccount({
    username: "verified-user",
    name: "Verified User",
    email: "verified@example.com",
    emailVerified: true,
  });
  const unverified = repository.seedAccount({
    username: "unverified-user",
    name: "Unverified User",
    email: "unverified@example.com",
  });
  const { service } = createService(repository);

  const verifiedProfile: ExternalIdentityProfile = {
    provider: "google",
    providerId: "google-verified-sub",
    name: "Verified User",
    email: "verified@example.com",
    emailVerified: true,
  };
  await assert.rejects(
    () => service.signInExternal(verifiedProfile),
    (error: unknown) =>
      error instanceof DomainError && error.code === "ACCOUNT_LINK_REQUIRES_SIGN_IN",
  );
  assert.equal((await service.listIdentities(verified.id)).length, 0);

  const linked = await service.linkExternal(verified.id, verifiedProfile);
  assert.equal(linked.id, verified.id);
  assert.equal((await service.listIdentities(verified.id)).length, 1);

  await assert.rejects(
    () =>
      service.signInExternal({
        ...verifiedProfile,
        providerId: "google-unverified-sub",
        email: "unverified@example.com",
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "ACCOUNT_LINK_REQUIRES_SIGN_IN",
  );
  assert.equal((await service.listIdentities(unverified.id)).length, 0);
});

test("auto account linking requires a verified provider email", async () => {
  const repository = new FakeRepository();
  const account = repository.seedAccount({
    name: "Verified Member",
    email: "member@example.com",
  });
  const { service } = createService(repository, "auto");
  const verifiedProfile: ExternalIdentityProfile = {
    provider: "google",
    providerId: "google-verified-member",
    name: "Verified Member",
    email: "member@example.com",
    emailVerified: true,
  };

  const linked = await service.signInExternal(verifiedProfile);
  assert.equal(linked.id, account.id);
  assert.equal(linked.emailVerified, true);
  assert.equal((await service.listIdentities(account.id)).length, 1);
  await assert.rejects(
    service.signInExternal({ ...verifiedProfile, providerId: "google-unverified-member", emailVerified: false }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "ACCOUNT_LINK_REQUIRES_SIGN_IN",
  );
});

test("deny account linking requires the staff.manage permission", async () => {
  const repository = new FakeRepository();
  const account = repository.seedAccount({ name: "Member", role: "user" });
  const { service } = createService(repository, "deny");
  const profile: ExternalIdentityProfile = {
    provider: "google",
    providerId: "google-member",
    name: "Member",
    emailVerified: false,
  };

  await assert.rejects(
    service.linkExternal(account.id, profile),
    (error: unknown) =>
      error instanceof DomainError && error.code === "ACCOUNT_LINK_ADMIN_REQUIRED",
  );

  const admin = repository.seedAccount({ name: "Admin", role: "admin" });
  const adminService = createService(
    repository,
    "deny",
    async () => ["staff.manage"],
  ).service;
  assert.equal((await adminService.linkExternal(admin.id, profile)).id, admin.id);
});

test("identity linking rejects accounts whose email is not verified", async () => {
  const repository = new FakeRepository();
  const account = repository.seedAccount({
    name: "Unverified Member",
    email: "member@example.com",
    emailVerified: false,
  });
  const { service } = createService(repository);
  const profile: ExternalIdentityProfile = {
    provider: "google",
    providerId: "google-unverified-member",
    name: "Unverified Member",
    email: "member@example.com",
    emailVerified: true,
  };

  await assert.rejects(
    () => service.linkExternal(account.id, profile),
    (error: unknown) =>
      error instanceof DomainError && error.code === "AUTH_EMAIL_NOT_VERIFIED",
  );
});

test("account link request rejects an email owned by another user", async () => {
  const repository = new FakeRepository();
  const first = repository.seedAccount({ name: "First", username: "first" });
  repository.seedAccount({
    name: "Second",
    username: "second",
    email: "second@example.com",
  });
  const { service, emails } = createService(repository);

  await assert.rejects(
    () => service.requestAccountLink(first.id, "second@example.com"),
    (error: unknown) => error instanceof DomainError && error.code === "ACCOUNT_LINK_REQUIRES_SIGN_IN",
  );
  assert.equal(emails.messages.length, 0);
});

test("a provider identity cannot be linked to two canonical users", async () => {
  const repository = new FakeRepository();
  const first = repository.seedAccount({ name: "First", username: "first" });
  const second = repository.seedAccount({ name: "Second", username: "second" });
  const { service } = createService(repository);
  const profile: ExternalIdentityProfile = {
    provider: "github",
    providerId: "github-subject-42",
    name: "GitHub Member",
    emailVerified: false,
  };

  await service.linkExternal(first.id, profile);
  await assert.rejects(
    () => service.linkExternal(second.id, profile),
    (error: unknown) => error instanceof DomainError && error.code === "IDENTITY_ALREADY_LINKED",
  );
  assert.equal((await service.listIdentities(first.id)).length, 1);
  assert.equal((await service.listIdentities(second.id)).length, 0);
});

test("the last sign-in identity cannot be unlinked", async () => {
  const { service, repository } = createService();
  const account = await service.register({
    username: "single-identity",
    password: "long-enough-password",
    name: "Single Identity",
  });
  const identity = await repository.findIdentityForUser(account.id, "local");
  assert.ok(identity);

  await assert.rejects(
    service.unlinkIdentity(account.id, identity.id),
    (error: unknown) => error instanceof DomainError && error.code === "LAST_IDENTITY",
  );
  assert.equal((await service.listIdentities(account.id)).length, 1);
});

test("manual OTP identity linking binds the request to its owner and challenge", async () => {
  const repository = new FakeRepository();
  const account = repository.seedAccount({ name: "Link Member" });
  const { service } = createService(repository);
  const request = await service.requestOtpIdentityLink(account.id, {
    channel: "sms_otp",
    destination: " +998901234567 ",
    challengeId: "otp-challenge-1",
    expiresAt: new Date("2026-02-01T00:05:00Z"),
  });

  assert.equal(repository.linkRequests[0].providerId, "+998901234567");
  assert.notEqual(repository.linkRequests[0].tokenHash, request.linkToken);
  assert.deepEqual(repository.linkAudit[0], {
    action: "IdentityLinkRequested",
    userId: account.id,
    provider: "sms_otp",
  });
  await assert.rejects(
    () => service.getPendingOtpIdentityLink(account.id + 1, request.linkToken),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_AUTH_TOKEN",
  );
  assert.equal(
    (await service.getPendingOtpIdentityLink(account.id, request.linkToken)).challengeId,
    "otp-challenge-1",
  );

  const identities = await service.confirmOtpIdentityLink(account.id, request.linkToken, {
    channel: "sms_otp",
    destination: "+998901234567",
    purpose: "link",
  });
  assert.equal(identities.length, 1);
  assert.equal(identities[0].provider, "sms_otp");
  assert.equal(identities[0].providerId, "+998901234567");
  await assert.rejects(
    () => service.confirmOtpIdentityLink(account.id, request.linkToken, {
      channel: "sms_otp",
      destination: "+998901234567",
      purpose: "link",
    }),
    (error: unknown) => error instanceof DomainError && error.code === "INVALID_AUTH_TOKEN",
  );
});

test("auto and manual policies never merge an OTP identity already owned by another user", async () => {
  for (const policy of ["auto", "manual"] as const) {
    const repository = new FakeRepository();
    const target = repository.seedAccount({ name: `Target ${policy}` });
    const owner = repository.seedAccount({ name: `Owner ${policy}` });
    await repository.addIdentity({
      userId: owner.id,
      provider: "telegram_otp",
      providerId: "telegram-chat",
      verifiedAt: new Date("2026-01-01T00:00:00Z"),
    });
    const { service } = createService(repository, policy);

    await assert.rejects(
      service.validateOtpIdentityLink(target.id, "telegram_otp", "telegram-chat"),
      (error: unknown) =>
        error instanceof DomainError && error.code === "IDENTITY_ALREADY_LINKED",
    );
    assert.equal((await service.listIdentities(target.id)).length, 0);
    assert.equal((await service.listIdentities(owner.id)).length, 1);
  }
});

test("identity link failures are audited without recording provider IDs or OTP values", async () => {
  const repository = new FakeRepository();
  const account = repository.seedAccount({ name: "Link Audit" });
  const { service } = createService(repository);

  await service.recordOtpIdentityLinkFailure(account.id, {
    provider: "telegram_otp",
    stage: "verify",
    errorCode: "OTP_INVALID",
    ip: "192.0.2.1",
  });

  assert.deepEqual(repository.linkAudit, [{
    action: "IdentityLinkFailed",
    userId: account.id,
    provider: "telegram_otp",
    stage: "verify",
    errorCode: "OTP_INVALID",
  }]);
  assert.equal(JSON.stringify(repository.linkAudit).includes("123456"), false);
  assert.equal(JSON.stringify(repository.linkAudit).includes("192.0.2.1"), false);
});

test("unlinking the last verified identity is rejected even when unverified identities remain", async () => {
  const repository = new FakeRepository();
  const account = repository.seedAccount({ name: "Identity Protection" });
  const verifiedAt = new Date("2026-01-01T00:00:00Z");
  await repository.addIdentity({
    userId: account.id,
    provider: "google",
    providerId: "verified-one",
    verifiedAt,
  });
  await repository.addIdentity({
    userId: account.id,
    provider: "github",
    providerId: "verified-two",
    verifiedAt,
  });
  await repository.addIdentity({
    userId: account.id,
    provider: "telegram",
    providerId: "unverified-one",
  });
  await repository.addIdentity({
    userId: account.id,
    provider: "apple",
    providerId: "unverified-two",
  });

  const { service } = createService(repository);
  await service.unlinkIdentity(account.id, 1);

  await assert.rejects(
    () => service.unlinkIdentity(account.id, 2),
    (error: unknown) => error instanceof DomainError && error.code === "LAST_IDENTITY",
  );
  assert.equal((await service.listIdentities(account.id)).length, 3);
});

test("Resend adapter sends through the connector with a stable idempotency key", async () => {
  let call:
    | {
        connector: string;
        path: string;
        options: { method?: string; headers?: Record<string, string>; body?: unknown };
      }
    | undefined;
  const sender = new ResendEmailSender("SPACE <auth@example.com>", {
    proxy: async (connector, path, options) => {
      call = { connector, path, options: options ?? {} };
      return new Response(JSON.stringify({ id: "resend-message-id" }), { status: 200 });
    },
  });

  await sender.send({
    to: "member@example.com",
    subject: "Sign in",
    text: "https://space.example/auth/magic-link#token=one-time",
    html: "<p>Sign in</p>",
    kind: "magic_login",
    idempotencyKey: "stable-token-digest",
  });

  assert.equal(call?.connector, "resend");
  assert.equal(call?.path, "/emails");
  assert.equal(call?.options.method, "POST");
  assert.equal(call?.options.headers?.["Idempotency-Key"], "stable-token-digest");
  assert.deepEqual(call?.options.body, {
    from: "SPACE <auth@example.com>",
    to: "member@example.com",
    subject: "Sign in",
    text: "https://space.example/auth/magic-link#token=one-time",
    html: "<p>Sign in</p>",
  });
});

test("Resend adapter rejects missing sender configuration without a network request", async () => {
  let called = false;
  const sender = new ResendEmailSender(undefined, {
    proxy: async () => {
      called = true;
      return new Response(null, { status: 200 });
    },
  });

  await assert.rejects(
    () =>
      sender.send({
        to: "member@example.com",
        subject: "Sign in",
        text: "link",
        kind: "magic_login",
        idempotencyKey: "digest",
      }),
    (error: unknown) =>
      error instanceof DomainError && error.code === "EMAIL_SENDER_NOT_CONFIGURED",
  );
  assert.equal(called, false);
});
