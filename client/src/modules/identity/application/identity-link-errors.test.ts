import { describe, expect, it } from "vitest";
import { ApiResponseError } from "@/api/http";
import { getIdentityLinkErrorKey } from "./identity-link-errors";

describe("identity link error codes", () => {
  it("maps email verification to a localized fallback", () => {
    const error = new ApiResponseError(403, "AUTH_EMAIL_NOT_VERIFIED", "403: hidden");
    expect(getIdentityLinkErrorKey(error)).toBe("emailNotVerified");
  });
});
