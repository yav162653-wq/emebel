import type { IdentityProvider } from "../../../../packages/contracts/src";

export interface AuthSessionInput {
  userId: number;
  identityId: number;
  expressSessionId: string;
  deviceId: string;
  ip: string | null;
  userAgent: string | null;
  expiresAt: Date;
}

export interface IdentitySessionView {
  id: string;
  identityId: number;
  provider: IdentityProvider;
  deviceId: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface AuthenticatedSessionRecord {
  id: string;
  identityId: number;
  userId: number;
  expiresAt: Date;
  revokedAt: Date | null;
  role: string;
  isActive: boolean;
  attributes: unknown;
}

export interface IdentitySessionRepository {
  create(input: AuthSessionInput): Promise<{ id: string }>;
  findForAuthentication(id: string): Promise<AuthenticatedSessionRecord | null>;
  listForUser(userId: number): Promise<IdentitySessionView[]>;
  revokeById(userId: number, sessionId: string, now: Date): Promise<number>;
  revokeForIdentity(userId: number, identityId: number, now: Date): Promise<number>;
  revokeForUser(userId: number, now: Date): Promise<number>;
  revokeByIdDirect(id: string, now: Date): Promise<void>;
}
