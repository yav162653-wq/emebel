import {
  api,
  type IdentityRecoveryRequest,
  type IdentityRecoveryVerify,
} from "@shared/routes";
import {
  apiFetchJson,
  apiRequestJson,
} from "@/api/http";

export function fetchIdentityRecoveryConfig() {
  return apiFetchJson(
    api.identity.recoveryConfig.path,
    api.identity.recoveryConfig.responses[200],
  );
}

export function requestIdentityRecovery(input: IdentityRecoveryRequest) {
  const parsed = api.identity.recoveryRequest.input.parse(input);
  return apiRequestJson(
    api.identity.recoveryRequest.method,
    api.identity.recoveryRequest.path,
    parsed,
    api.identity.recoveryRequest.responses[202],
  );
}

export function verifyIdentityRecovery(input: IdentityRecoveryVerify) {
  const parsed = api.identity.recoveryVerify.input.parse(input);
  return apiRequestJson(
    api.identity.recoveryVerify.method,
    api.identity.recoveryVerify.path,
    parsed,
    api.identity.recoveryVerify.responses[200],
  );
}
