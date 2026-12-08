import { DomainError } from "../../../../packages/kernel/src";
import type { ExternalIdentityProfile } from "../../../../packages/contracts/src";
import type { ExternalAuthProvider } from "../domain/external-auth";

export class AppleIdentityProvider implements ExternalAuthProvider {
  readonly provider = "apple" as const;
  readonly redirectUri = undefined;

  isConfigured(): boolean {
    return false;
  }

  async authorizationUrl(): Promise<string> {
    throw new DomainError(
      "IDENTITY_PROVIDER_NOT_IMPLEMENTED",
      "Apple sign-in is not implemented",
    );
  }

  async verify(): Promise<ExternalIdentityProfile> {
    throw new DomainError(
      "IDENTITY_PROVIDER_NOT_IMPLEMENTED",
      "Apple sign-in is not implemented",
    );
  }
}
