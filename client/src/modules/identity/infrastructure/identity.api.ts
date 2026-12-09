import {
  api,
  buildUrl,
  type IdentityLinkConfirm,
  type IdentityLinkConfirmResponse,
  type IdentityLinkRequest,
  type IdentityLinkRequestResponse,
  type PublicIdentity,
} from "@shared/routes";
import { apiFetchJson, apiRequest, apiRequestJson, apiResponseJson } from "@/api/http";

export async function fetchLinkedIdentities(): Promise<PublicIdentity[]> {
  return apiFetchJson(
    api.auth.identities.path,
    api.auth.identities.responses[200],
  );
}

export async function requestTelegramIdentityLink(
  destination: string,
): Promise<IdentityLinkRequestResponse> {
  const input: IdentityLinkRequest = api.identity.linkRequest.input.parse({
    channel: "telegram_otp",
    destination,
  });
  return apiRequestJson(
    api.identity.linkRequest.method,
    api.identity.linkRequest.path,
    input,
    api.identity.linkRequest.responses[202],
  );
}

export async function verifyTelegramIdentityLink(
  input: IdentityLinkConfirm,
): Promise<IdentityLinkConfirmResponse> {
  const parsed = api.identity.linkConfirm.input.parse(input);
  return apiRequestJson(
    api.identity.linkConfirm.method,
    api.identity.linkConfirm.path,
    parsed,
    api.identity.linkConfirm.responses[201],
  );
}

export async function unlinkIdentity(identityId: number): Promise<PublicIdentity[]> {
  const path = buildUrl(api.auth.unlinkIdentity.path, { identityId });
  const response = await apiRequest(api.auth.unlinkIdentity.method, path);
  return apiResponseJson(response, api.auth.unlinkIdentity.responses[200]);
}
