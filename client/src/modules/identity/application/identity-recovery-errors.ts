import { ApiResponseError } from "@/api/http";

export type IdentityRecoveryErrorKey =
  | "recoveryInvalidPassword"
  | "recoveryNotEligible"
  | "recoveryRateLimited"
  | "recoveryDisabled"
  | "recoveryCodeInvalidOrExpired"
  | "recoveryError";

export function getIdentityRecoveryErrorKey(error: unknown): IdentityRecoveryErrorKey {
  if (!(error instanceof ApiResponseError)) return "recoveryError";
  if (error.code === "INVALID_CREDENTIALS") return "recoveryInvalidPassword";
  if (error.status === 409 || error.code === "IDENTITY_RECOVERY_NOT_ELIGIBLE") {
    return "recoveryNotEligible";
  }
  if (error.status === 429 || error.code?.includes("RATE_LIMITED")) {
    return "recoveryRateLimited";
  }
  if (error.status === 501 || error.code === "IDENTITY_RECOVERY_DISABLED") {
    return "recoveryDisabled";
  }
  if (error.status === 400 || error.code === "OTP_INVALID") {
    return "recoveryCodeInvalidOrExpired";
  }
  return "recoveryError";
}
