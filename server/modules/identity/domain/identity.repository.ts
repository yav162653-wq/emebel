import type { IdentityProvider } from "../../../../packages/contracts/src";
import type { UserRole } from "../../../../lib/api-zod/src";

export interface IdentityAccount {
  id: number;
  username: string | null;
  name: string;
  email: string | null;
  emailVerifiedAt: Date | null;
  role: UserRole;
  isActive: boolean;
  createdAt: Date;
  memberships: IdentityMembership[];
}

export interface IdentityMembership {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  plan: string;
  role: string;
  status: string;
}

export interface StoredIdentity {
  id: number;
  userId: number;
  provider: IdentityProvider;
  providerId: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  verifiedAt: Date | null;
}

export interface StoredIdentityLinkRequest {
  userId: number;
  provider: "telegram_otp" | "sms_otp";
  providerId: string;
  challengeId: string;
  expiresAt: Date;
}

export interface StoredAuthToken {
  id: string;
  userId: number | null;
  email: string | null;
  type: string;
  expiresAt: Date;
}

export interface IdentityRepository {
  findUserById(id: number): Promise<IdentityAccount | null>;
  findUserByUsername(username: string): Promise<IdentityAccount | null>;
  findUserByEmail(email: string): Promise<IdentityAccount | null>;
  findIdentity(provider: IdentityProvider, providerId: string): Promise<StoredIdentity | null>;
  findIdentityForUser(userId: number, provider: IdentityProvider): Promise<StoredIdentity | null>;
  findLocalPasswordHash(username: string): Promise<string | null>;
  updateLocalPasswordHash(username: string, passwordHash: string): Promise<void>;
  ensurePersonalWorkspace(userId: number): Promise<void>;
  createLocalAccount(input: {
    username: string;
    name: string;
    email: string | null;
    passwordHash: string;
    role?: UserRole;
  }): Promise<IdentityAccount>;
  createEmailAccount(input: { email: string }): Promise<IdentityAccount>;
  createOtpAccount(input: {
    provider: "telegram_otp" | "sms_otp";
    providerId: string;
    name: string;
  }): Promise<IdentityAccount>;
  createExternalAccount(input: {
    provider: Exclude<IdentityProvider, "local" | "email">;
    providerId: string;
    name: string;
    email: string | null;
    emailVerified: boolean;
    credentials: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
  }): Promise<IdentityAccount>;
  addIdentity(input: {
    userId: number;
    provider: IdentityProvider;
    providerId: string;
    credentials?: Record<string, unknown>;
    verifiedAt?: Date | null;
    metadata?: Record<string, unknown>;
    attributes?: Record<string, unknown>;
    actorId?: number | null;
    ip?: string | null;
    verifiedEmail?: string;
  }): Promise<StoredIdentity>;
  removeIdentity(userId: number, identityId: number, ip?: string | null): Promise<StoredIdentity>;
  createIdentityLinkRequest(input: {
    userId: number;
    provider: "telegram_otp" | "sms_otp";
    providerId: string;
    challengeId: string;
    tokenHash: string;
    expiresAt: Date;
    ip?: string | null;
  }): Promise<void>;
  findIdentityLinkRequest(
    userId: number,
    tokenHash: string,
    now: Date,
  ): Promise<StoredIdentityLinkRequest | null>;
  confirmIdentityLink(input: {
    userId: number;
    provider: "telegram_otp" | "sms_otp";
    providerId: string;
    challengeId: string;
    tokenHash: string;
    now: Date;
    ip?: string | null;
  }): Promise<StoredIdentity | null>;
  recordIdentityLinkFailure(input: {
    userId: number;
    provider?: "telegram_otp" | "sms_otp";
    stage: "request" | "verify";
    errorCode: string;
    ip?: string | null;
  }): Promise<void>;
  touchIdentity(id: number, credentials?: Record<string, unknown>): Promise<void>;
  updateProfile(id: number, input: { name?: string; email?: string }): Promise<IdentityAccount>;
  markEmailVerified(id: number, email: string): Promise<IdentityAccount>;
  listIdentities(userId: number): Promise<StoredIdentity[]>;
  createAuthToken(input: {
    userId: number | null;
    email: string | null;
    type: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  consumeAuthToken(tokenHash: string, type: string, now: Date): Promise<StoredAuthToken | null>;
}