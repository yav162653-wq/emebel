import { ApiResponseError } from "@/api/http";

export type IdentityLinkErrorKey =
  | "identityLinkDisabled"
  | "identityAlreadyLinked"
  | "identityLinkRateLimited"
  | "identityLinkDenied"
  | "identityLinkInvalidOrExpired"
  | "identityLastMethod"
  | "emailNotVerified"
  | "identityLinkError";

export function getIdentityLinkErrorKey(error: unknown): IdentityLinkErrorKey {
  if (!(error instanceof ApiResponseError)) return "identityLinkError";
  if (error.code === "AUTH_EMAIL_NOT_VERIFIED") return "emailNotVerified";
  if (error.status === 501 || error.code === "OTP_PROVIDER_NOT_IMPLEMENTED") {
    return "identityLinkDisabled";
  }
  if (error.status === 409 || error.code === "IDENTITY_ALREADY_LINKED") {
    return "identityAlreadyLinked";
  }
  if (error.status === 429 || error.code?.includes("RATE_LIMITED")) {
    return "identityLinkRateLimited";
  }
  if (error.status === 403 || error.code === "ACCOUNT_LINK_ADMIN_REQUIRED") {
    return "identityLinkDenied";
  }
  if (error.code === "LAST_IDENTITY") return "identityLastMethod";
  if (error.status === 400 || error.code === "OTP_INVALID") {
    return "identityLinkInvalidOrExpired";
  }
  return "identityLinkError";
}
