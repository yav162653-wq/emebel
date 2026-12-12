import { DomainError, systemClock, type Clock } from "../../../../packages/kernel/src";
import type {
  ExternalIdentityProfile,
  PublicIdentity,
  PublicUser,
  AccountLinkingPolicy,
} from "../../../../packages/contracts/src";
import type {
  EmailSender,
  OneTimeTokenService,
  PasswordHasher,
} from "../../../../packages/platform/src";
import {
  ACCOUNT_LINK_TOKEN,
  EMAIL_PROVIDER,
  LOCAL_PROVIDER,
  MAGIC_LOGIN_TOKEN,
  normalizeEmail,
  normalizeExternalProfile,
  normalizeUsername,
} from "../domain/identity";
import { identityProviderSchema, type UserRole } from "../../../../lib/api-zod/src";
import type {
  IdentityAccount,
  IdentityRepository,
  StoredIdentityLinkRequest,
} from "../domain/identity.repository";
import type { OtpChannel, VerifiedOtpChallenge } from "../domain/otp";
import { normalizeOtpDestination } from "../domain/otp";

const otpIdentityProviders: Record<OtpChannel, "telegram_otp" | "sms_otp"> = {
  telegram_otp: "telegram_otp",
  sms_otp: "sms_otp",
};

export interface IdentityServiceDependencies {
  repository: IdentityRepository;
  passwordHasher: PasswordHasher;
  tokenService: OneTimeTokenService;
  emailSender: EmailSender;
  clock?: Clock;
  appOrigin: string;
  magicLinkTtlMs: number;
  permissionsForRole(role: UserRole): Promise<string[]>;
  accountLinkingPolicy: AccountLinkingPolicy;
}

function toPublicUser(account: IdentityAccount, permissions: string[]): PublicUser {
  return {
    id: account.id,
    username: account.username,
    name: account.name,
    email: account.email,
    emailVerified: Boolean(account.emailVerifiedAt),
    role: account.role,
    permissions,
    createdAt: account.createdAt.toISOString(),
    workspaces: account.memberships.map((membership) => ({
      id: membership.id,
      organizationId: membership.organizationId,
      organizationName: membership.organizationName,
      organizationSlug: membership.organizationSlug,
      plan: membership.plan,
      role: membership.role,
      status: membership.status,
    })),
  };
}

function toPublicIdentity(identity: Awaited<ReturnType<IdentityRepository["listIdentities"]>>[number]): PublicIdentity {
  return {
    id: identity.id,
    provider: identity.provider,
    providerId: identity.providerId,
    createdAt: identity.createdAt.toISOString(),
    verifiedAt: identity.verifiedAt?.toISOString() ?? null,
    lastUsedAt: identity.lastUsedAt?.toISOString() ?? null,
  };
}

export class IdentityService {
  private readonly clock: Clock;

  constructor(private readonly dependencies: IdentityServiceDependencies) {
    this.clock = dependencies.clock ?? systemClock;
  }

  async register(input: {
    username: string;
    password: string;
    name: string;
    email?: string;
  }): Promise<PublicUser> {
    const username = normalizeUsername(input.username);
    const email = input.email ? normalizeEmail(input.email) : null;

    if (await this.dependencies.repository.findUserByUsername(username)) {
      throw new DomainError("USERNAME_TAKEN", "Username already taken");
    }
    if (email && (await this.dependencies.repository.findUserByEmail(email))) {
      throw new DomainError("EMAIL_IN_USE", "Email is already in use");
    }

    const passwordHash = await this.dependencies.passwordHasher.hash(input.password);
    const account = await this.dependencies.repository.createLocalAccount({
      username,
      name: input.name.trim(),
      email,
      passwordHash,
    });
    return this.toPublicUser(account);
  }

  async login(usernameInput: string, password: string): Promise<PublicUser> {
    const username = normalizeUsername(usernameInput);
    const [account, passwordHash] = await Promise.all([
      this.dependencies.repository.findUserByUsername(username),
      this.dependencies.repository.findLocalPasswordHash(username),
    ]);

    if (
      !account
      || !account.isActive
      || !passwordHash
      || !(await this.dependencies.passwordHasher.verify(password, passwordHash))
    ) {
      throw new DomainError("INVALID_CREDENTIALS", "Invalid credentials");
    }

    const identity = await this.dependencies.repository.findIdentity(LOCAL_PROVIDER, username);
    if (identity) await this.dependencies.repository.touchIdentity(identity.id);
    const refreshed = await this.getById(account.id);
    if (!refreshed) throw new DomainError("ACCOUNT_NOT_FOUND", "Account not found");
    return refreshed;
  }

  async verifyAdminPasswordForUser(userId: number, password: string): Promise<boolean> {
    const account = await this.dependencies.repository.findUserById(userId);
    if (
      !account
      || !account.isActive
      || account.role !== "admin"
      || !account.username
    ) {
      return false;
    }
    const passwordHash = await this.dependencies.repository.findLocalPasswordHash(account.username);
    return Boolean(
      passwordHash
      && await this.dependencies.passwordHasher.verify(password, passwordHash),
    );
  }

  async hasOtpIdentity(channel: OtpChannel, destination: string): Promise<boolean> {
    return Boolean(await this.dependencies.repository.findIdentity(
      otpIdentityProviders[channel],
      normalizeOtpDestination(destination),
    ));
  }

  async signInOtp(
    channel: OtpChannel,
    destinationInput: string,
    name?: string,
  ): Promise<PublicUser> {
    const destination = normalizeOtpDestination(destinationInput);
    const provider = otpIdentityProviders[channel];
    const existingIdentity = await this.dependencies.repository.findIdentity(provider, destination);
    if (existingIdentity) {
      const account = await this.requireAccount(existingIdentity.userId);
      await this.dependencies.repository.touchIdentity(existingIdentity.id);
      return this.toPublicUser(account);
    }
    if (!name?.trim()) {
      throw new DomainError("OTP_NAME_REQUIRED", "A display name is required for a new OTP account");
    }

    try {
      return this.toPublicUser(await this.dependencies.repository.createOtpAccount({
        provider,
        providerId: destination,
        name: name.trim(),
      }));
    } catch (error) {
      const racedIdentity = await this.dependencies.repository.findIdentity(provider, destination);
      if (!racedIdentity) throw error;
      return this.toPublicUser(await this.requireAccount(racedIdentity.userId));
    }
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const account = await this.requireAccount(userId);
    if (!account.username) {
      throw new DomainError(
        "PASSWORD_SIGN_IN_NOT_CONFIGURED",
        "This account does not use password sign-in",
      );
    }

    const currentHash = await this.dependencies.repository.findLocalPasswordHash(account.username);
    if (!currentHash) {
      throw new DomainError(
        "PASSWORD_SIGN_IN_NOT_CONFIGURED",
        "This account does not use password sign-in",
      );
    }
    if (!(await this.dependencies.passwordHasher.verify(currentPassword, currentHash))) {
      throw new DomainError("INVALID_CREDENTIALS", "Current password is incorrect");
    }

    const newHash = await this.dependencies.passwordHasher.hash(newPassword);
    await this.dependencies.repository.updateLocalPasswordHash(account.username, newHash);
  }

  async getById(id: number): Promise<PublicUser | null> {
    const account = await this.dependencies.repository.findUserById(id);
    if (account && !account.isActive) return null;
    if (account && account.memberships.length === 0) {
      await this.dependencies.repository.ensurePersonalWorkspace(id);
    }
    const refreshed =
      account?.memberships.length === 0
        ? await this.dependencies.repository.findUserById(id)
        : account;
    return refreshed ? this.toPublicUser(refreshed) : null;
  }

  async updateProfile(
    id: number,
    input: { name?: string; email?: string },
  ): Promise<PublicUser> {
    if (input.email) {
      const email = normalizeEmail(input.email);
      const existing = await this.dependencies.repository.findUserByEmail(email);
      if (existing && existing.id !== id) throw new DomainError("EMAIL_IN_USE", "Email is already in use");
      input = { ...input, email };
    }
    const account = await this.dependencies.repository.updateProfile(id, input);
    return this.toPublicUser(account);
  }

  async listIdentities(userId: number): Promise<PublicIdentity[]> {
    const identities = await this.dependencies.repository.listIdentities(userId);
    return identities.map(toPublicIdentity);
  }

  async getIdentityIdForUser(
    userId: number,
    provider: string,
    providerId?: string,
  ): Promise<number> {
    const parsedProvider = identityProviderSchema.safeParse(provider);
    if (!parsedProvider.success) {
      throw new DomainError("UNSUPPORTED_IDENTITY_PROVIDER", "Unsupported sign-in provider");
    }
    const identity = providerId
      ? await this.dependencies.repository.findIdentity(parsedProvider.data, providerId)
      : await this.dependencies.repository.findIdentityForUser(userId, parsedProvider.data);
    if (identity?.userId !== userId) {
      throw new DomainError("IDENTITY_NOT_FOUND", "Sign-in identity not found");
    }
    return identity.id;
  }

  async unlinkIdentity(
    userId: number,
    identityId: number,
    ip?: string | null,
  ): Promise<PublicIdentity[]> {
    await this.dependencies.repository.removeIdentity(userId, identityId, ip);
    return this.listIdentities(userId);
  }

  async recordOtpIdentityLinkFailure(
    userId: number,
    input: {
      provider?: OtpChannel;
      stage: "request" | "verify";
      errorCode: string;
      ip?: string | null;
    },
  ): Promise<void> {
    await this.dependencies.repository.recordIdentityLinkFailure({
      userId,
      provider: input.provider,
      stage: input.stage,
      errorCode: input.errorCode,
      ip: input.ip,
    });
  }

  async requestOtpIdentityLink(
    userId: number,
    input: {
      channel: OtpChannel;
      destination: string;
      challengeId: string;
      expiresAt: Date;
      ip?: string | null;
    },
  ): Promise<{ linkToken: string; expiresAt: Date }> {
    await this.validateOtpIdentityLink(userId, input.channel, input.destination);
    const providerId = normalizeOtpDestination(input.destination);
    const token = this.dependencies.tokenService.issue();
    await this.dependencies.repository.createIdentityLinkRequest({
      userId,
      provider: input.channel,
      providerId,
      challengeId: input.challengeId,
      tokenHash: token.hash,
      expiresAt: input.expiresAt,
      ip: input.ip,
    });
    return { linkToken: token.raw, expiresAt: input.expiresAt };
  }

  async validateOtpIdentityLink(
    userId: number,
    channel: OtpChannel,
    destination: string,
  ): Promise<void> {
    const account = await this.requireAccount(userId);
    await this.assertIdentityLinkAllowed(account);
    if (
      await this.dependencies.repository.findIdentity(
        channel,
        normalizeOtpDestination(destination),
      )
    ) {
      throw new DomainError(
        "IDENTITY_ALREADY_LINKED",
        "This identity is already linked to an account",
      );
    }
  }

  async getPendingOtpIdentityLink(
    userId: number,
    rawToken: string,
  ): Promise<StoredIdentityLinkRequest> {
    const pending = await this.dependencies.repository.findIdentityLinkRequest(
      userId,
      this.dependencies.tokenService.hash(rawToken),
      this.clock.now(),
    );
    if (!pending) {
      throw new DomainError("INVALID_AUTH_TOKEN", "Identity link request is invalid or expired");
    }
    return pending;
  }

  async confirmOtpIdentityLink(
    userId: number,
    rawToken: string,
    verified: VerifiedOtpChallenge,
    ip?: string | null,
  ): Promise<PublicIdentity[]> {
    const account = await this.requireAccount(userId);
    await this.assertIdentityLinkAllowed(account);
    const pending = await this.getPendingOtpIdentityLink(userId, rawToken);
    if (
      verified.purpose !== "link"
      || verified.channel !== pending.provider
      || normalizeOtpDestination(verified.destination) !== pending.providerId
    ) {
      throw new DomainError("OTP_INVALID", "OTP is invalid, expired, or already used");
    }

    const identity = await this.dependencies.repository.confirmIdentityLink({
      userId,
      provider: pending.provider,
      providerId: pending.providerId,
      challengeId: pending.challengeId,
      tokenHash: this.dependencies.tokenService.hash(rawToken),
      now: this.clock.now(),
      ip,
    });
    if (!identity) {
      throw new DomainError("INVALID_AUTH_TOKEN", "Identity link request is invalid or expired");
    }
    return this.listIdentities(userId);
  }

  async requestMagicLink(emailInput: string): Promise<void> {
    const email = normalizeEmail(emailInput);
    const account = await this.dependencies.repository.findUserByEmail(email);
    const token = this.dependencies.tokenService.issue();
    const expiresAt = new Date(this.clock.now().getTime() + this.dependencies.magicLinkTtlMs);

    await this.dependencies.repository.createAuthToken({
      userId: account?.id ?? null,
      email,
      type: MAGIC_LOGIN_TOKEN,
      tokenHash: token.hash,
      expiresAt,
    });

    const link = `${this.dependencies.appOrigin}/auth/magic-link#token=${encodeURIComponent(token.raw)}`;
    await this.dependencies.emailSender.send({
      to: email,
      kind: "magic_login",
      subject: "Your secure sign-in link",
      text: link,
      html: `<p>Use this secure sign-in link. It expires soon:</p><p><a href="${link}">Sign in</a></p>`,
      idempotencyKey: token.hash,
    });
  }

  async consumeMagicLink(rawToken: string, ip?: string | null): Promise<PublicUser> {
    const pending = await this.consumeToken(rawToken, MAGIC_LOGIN_TOKEN);
    if (!pending.email) throw new DomainError("INVALID_AUTH_TOKEN", "Invalid or expired sign-in link");

    let account: IdentityAccount;
    if (pending.userId) {
      account = await this.requireAccount(pending.userId);
      const emailIdentity = await this.dependencies.repository.findIdentity(
        EMAIL_PROVIDER,
        pending.email,
      );
      if (!emailIdentity) {
        await this.dependencies.repository.addIdentity({
          userId: account.id,
          provider: EMAIL_PROVIDER,
          providerId: pending.email,
          verifiedAt: this.clock.now(),
          ip,
        });
      }
      account = await this.dependencies.repository.markEmailVerified(account.id, pending.email);
    } else {
      account = await this.dependencies.repository.createEmailAccount({ email: pending.email });
    }
    return this.toPublicUser(account);
  }

  async requestAccountLink(userId: number, emailInput: string): Promise<void> {
    const email = normalizeEmail(emailInput);
    await this.requireAccount(userId);
    const existing = await this.dependencies.repository.findUserByEmail(email);
    if (existing && existing.id !== userId) {
      throw new DomainError(
        "ACCOUNT_LINK_REQUIRES_SIGN_IN",
        "That email already belongs to another account. Sign in to that account before linking providers.",
      );
    }

    const token = this.dependencies.tokenService.issue();
    const expiresAt = new Date(this.clock.now().getTime() + this.dependencies.magicLinkTtlMs);
    await this.dependencies.repository.createAuthToken({
      userId,
      email,
      type: ACCOUNT_LINK_TOKEN,
      tokenHash: token.hash,
      expiresAt,
    });

    const link = `${this.dependencies.appOrigin}/auth/account-link#token=${encodeURIComponent(token.raw)}`;
    await this.dependencies.emailSender.send({
      to: email,
      kind: "account_link",
      subject: "Confirm your account email",
      text: link,
      html: `<p>Confirm this email for your account:</p><p><a href="${link}">Confirm email</a></p>`,
      idempotencyKey: token.hash,
    });
  }

  async consumeAccountLink(rawToken: string, ip?: string | null): Promise<PublicUser> {
    const pending = await this.consumeToken(rawToken, ACCOUNT_LINK_TOKEN);
    if (!pending.userId || !pending.email) {
      throw new DomainError("INVALID_AUTH_TOKEN", "Invalid or expired account link");
    }

    const existingIdentity = await this.dependencies.repository.findIdentity(EMAIL_PROVIDER, pending.email);
    if (existingIdentity && existingIdentity.userId !== pending.userId) {
      throw new DomainError("EMAIL_IN_USE", "Email is already linked to another account");
    }
    if (!existingIdentity) {
      await this.dependencies.repository.addIdentity({
        userId: pending.userId,
        provider: EMAIL_PROVIDER,
        providerId: pending.email,
        verifiedAt: this.clock.now(),
        ip,
      });
    }

    return this.toPublicUser(
      await this.dependencies.repository.markEmailVerified(pending.userId, pending.email),
    );
  }

  async signInExternal(
    profileInput: ExternalIdentityProfile,
    context: { ip?: string | null } = {},
  ): Promise<PublicUser> {
    const profile = normalizeExternalProfile(profileInput);
    const existingIdentity = await this.dependencies.repository.findIdentity(
      profile.provider,
      profile.providerId,
    );

    if (existingIdentity) {
      await this.dependencies.repository.touchIdentity(existingIdentity.id, profile.credentials);
      return this.toPublicUser(await this.requireAccount(existingIdentity.userId));
    }

    const profileEmail = profile.email;
    const existingAccount = profileEmail
      ? await this.dependencies.repository.findUserByEmail(profileEmail)
      : null;
    if (existingAccount && profileEmail) {
      if (this.dependencies.accountLinkingPolicy === "auto" && profile.emailVerified) {
        await this.dependencies.repository.addIdentity({
          userId: existingAccount.id,
          provider: profile.provider,
          providerId: profile.providerId,
          credentials: profile.credentials,
          metadata: profile.metadata,
          attributes: profile.attributes,
          verifiedAt: this.clock.now(),
          actorId: null,
          ip: context.ip,
          verifiedEmail: profileEmail,
        });
        const account = await this.requireAccount(existingAccount.id);
        return this.toPublicUser(account);
      }
      if (this.dependencies.accountLinkingPolicy === "deny") {
        throw new DomainError(
          "ACCOUNT_LINK_ADMIN_REQUIRED",
          "This identity can only be linked through an administrator-approved flow",
        );
      }
      throw new DomainError(
        "ACCOUNT_LINK_REQUIRES_SIGN_IN",
        "Sign in to the existing account and link this provider from account settings",
      );
    }

    const account = await this.dependencies.repository.createExternalAccount({
      provider: profile.provider,
      providerId: profile.providerId,
      name: profile.name,
      email: profile.email ?? null,
      emailVerified: profile.emailVerified,
      credentials: profile.credentials ?? {},
      metadata: profile.metadata,
      attributes: profile.attributes,
    });
    return this.toPublicUser(account);
  }

  async linkExternal(
    userId: number,
    profileInput: ExternalIdentityProfile,
    context: { ip?: string | null } = {},
  ): Promise<PublicUser> {
    const profile = normalizeExternalProfile(profileInput);
    const account = await this.requireAccount(userId);
    await this.assertIdentityLinkAllowed(account);
    const existingIdentity = await this.dependencies.repository.findIdentity(
      profile.provider,
      profile.providerId,
    );
    if (existingIdentity) {
      if (existingIdentity.userId !== userId) {
        throw new DomainError(
          "IDENTITY_ALREADY_LINKED",
          "This provider account is already linked to another user",
        );
      }
      await this.dependencies.repository.touchIdentity(existingIdentity.id);
      const current = await this.getById(userId);
      if (!current) throw new DomainError("ACCOUNT_NOT_FOUND", "Account not found");
      return current;
    }

    if (profile.email && profile.emailVerified) {
      const emailOwner = await this.dependencies.repository.findUserByEmail(profile.email);
      if (emailOwner && emailOwner.id !== userId) {
        throw new DomainError("EMAIL_IN_USE", "This verified email belongs to another account");
      }
    }

    try {
      await this.dependencies.repository.addIdentity({
        userId,
        provider: profile.provider,
        providerId: profile.providerId,
        credentials: profile.credentials,
        metadata: profile.metadata,
        attributes: profile.attributes,
        verifiedAt: this.clock.now(),
        ip: context.ip,
      });
    } catch (error) {
      const racedIdentity = await this.dependencies.repository.findIdentity(
        profile.provider,
        profile.providerId,
      );
      if (!racedIdentity) throw error;
      if (racedIdentity.userId !== userId) {
        throw new DomainError(
          "IDENTITY_ALREADY_LINKED",
          "This provider account is already linked to another user",
        );
      }
    }

    const refreshed = await this.getById(account.id);
    if (!refreshed) throw new DomainError("ACCOUNT_NOT_FOUND", "Account not found");
    return refreshed;
  }

  private async consumeToken(rawToken: string, type: string) {
    const tokenHash = this.dependencies.tokenService.hash(rawToken);
    const pending = await this.dependencies.repository.consumeAuthToken(
      tokenHash,
      type,
      this.clock.now(),
    );
    if (!pending) throw new DomainError("INVALID_AUTH_TOKEN", "Invalid or expired authentication link");
    return pending;
  }

  private async requireAccount(id: number): Promise<IdentityAccount> {
    const account = await this.dependencies.repository.findUserById(id);
    if (!account || !account.isActive) {
      throw new DomainError("ACCOUNT_NOT_FOUND", "Account not found");
    }
    return account;
  }

  private async assertIdentityLinkAllowed(account: IdentityAccount): Promise<void> {
    if (!account.emailVerifiedAt) {
      throw new DomainError(
        "AUTH_EMAIL_NOT_VERIFIED",
        "Email verification is required before linking another identity",
      );
    }
    if (
      this.dependencies.accountLinkingPolicy === "deny"
      && !(await this.dependencies.permissionsForRole(account.role)).includes("staff.manage")
    ) {
      throw new DomainError(
        "ACCOUNT_LINK_ADMIN_REQUIRED",
        "Only an administrator can link this identity",
      );
    }
  }

  private async toPublicUser(account: IdentityAccount): Promise<PublicUser> {
    return toPublicUser(
      account,
      await this.dependencies.permissionsForRole(account.role),
    );
  }
}