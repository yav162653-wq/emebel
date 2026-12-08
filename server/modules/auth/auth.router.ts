// Compatibility entrypoint. The implementation lives in the DDD Identity module.
import {
  externalAuthService,
  identitySessionService,
  identityAppOrigin,
  identityService,
  otpService,
} from "../identity/composition";
import { createIdentityRouter } from "../identity/presentation/identity.router";

export { createIdentityRouter };
export default createIdentityRouter({
  externalAuthService,
  identitySessionService,
  identityAppOrigin,
  identityService,
  otpService,
});
