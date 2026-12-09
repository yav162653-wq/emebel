export type IdentityProvider =
  | "local"
  | "email"
  | "google"
  | "github"
  | "telegram"
  | "apple"
  | "telegram_otp"
  | "sms_otp";

export type OAuthIdentityProvider = Exclude<
  IdentityProvider,
  "local" | "email" | "telegram_otp" | "sms_otp"
>;

export type AccountLinkingPolicy = "auto" | "manual" | "deny";

export interface WorkspaceMembership {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  plan: string;
  role: string;
  status: string;
}

export interface PublicUser {
  id: number;
  username: string | null;
  name: string;
  email: string | null;
  emailVerified: boolean;
  role: string;
  permissions: string[];
  createdAt: string;
  workspaces: WorkspaceMembership[];
}

export interface PublicIdentity {
  id: number;
  provider: IdentityProvider | string;
  providerId: string;
  createdAt: string;
  verifiedAt: string | null;
  lastUsedAt: string | null;
}

export interface ProviderProfile {
  provider: OAuthIdentityProvider;
  providerId: string;
  name: string;
  email?: string;
  emailVerified: boolean;
  credentials?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
}

export type ExternalIdentityProfile = ProviderProfile;