import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runStagingSmoke } from "./staging-smoke.mjs";

function requiredEnvironment(environment, name) {
  const value = environment[name];
  if (!value) throw new Error(`Required staging smoke-test setting is missing: ${name}.`);
  return value;
}

export function validateSmokeConfiguration(environment) {
  const baseUrl = requiredEnvironment(environment, "STAGING_BASE_URL");
  if (baseUrl !== "https://staging.emebelpro.uz") {
    throw new Error("The smoke-test target is not the approved staging environment.");
  }
  if (environment.STAGING_DEPLOY_ENABLED !== "false") {
    throw new Error("Set the staging deploy gate to false before running the smoke test.");
  }
  return { baseUrl };
}

export async function runStagingSmokeOnly(environment = process.env) {
  const { baseUrl } = validateSmokeConfiguration(environment);
  const username = requiredEnvironment(environment, "STAGING_SMOKE_USERNAME");
  const password = requiredEnvironment(environment, "STAGING_SMOKE_PASSWORD");
  await runStagingSmoke({ baseUrl, username, password });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runStagingSmokeOnly().catch((error) => {
    console.error(
      error instanceof Error ? error.message : "The staging smoke test failed unexpectedly.",
    );
    process.exitCode = 1;
  });
}
