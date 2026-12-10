import assert from "node:assert/strict";
import test from "node:test";
import { validateSmokeConfiguration } from "./staging-smoke-only.mjs";

test("requires the pinned staging URL and disabled deploy gate", () => {
  const environment = {
    STAGING_BASE_URL: "https://staging.emebelpro.uz",
    STAGING_DEPLOY_ENABLED: "false",
  };
  assert.deepEqual(validateSmokeConfiguration(environment), {
    baseUrl: "https://staging.emebelpro.uz",
  });
  assert.throws(
    () => validateSmokeConfiguration({ ...environment, STAGING_DEPLOY_ENABLED: "true" }),
    /deploy gate to false/,
  );
  assert.throws(
    () => validateSmokeConfiguration({
      ...environment,
      STAGING_BASE_URL: "https://emebelpro.uz",
    }),
    /target is not the approved staging environment/,
  );
});
