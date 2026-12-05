export const E2E_DATABASE_URL =
  "postgresql://postgres:disposable-e2e-only@127.0.0.1:55438/emebel_e2e_test?schema=public";
export const E2E_APP_PORT_MIN = 49152;
export const E2E_APP_PORT_MAX = 65535;

export function getE2eSettings(environment: NodeJS.ProcessEnv): {
  appUrl: string;
  appPort: number;
} {
  const appPort = Number(environment.E2E_APP_PORT);
  const appUrl = `http://127.0.0.1:${appPort}`;
  if (
    environment.E2E_TEST_RUN !== "true"
    || environment.E2E_DATABASE_URL !== E2E_DATABASE_URL
    || environment.DATABASE_URL !== E2E_DATABASE_URL
    || environment.MIGRATION_DATABASE_URL !== E2E_DATABASE_URL
    || !Number.isInteger(appPort)
    || appPort < E2E_APP_PORT_MIN
    || appPort > E2E_APP_PORT_MAX
    || environment.E2E_APP_URL !== appUrl
    || environment.APP_ORIGIN !== appUrl
    || environment.PORT !== String(appPort)
  ) {
    throw new Error(
      "E2E is restricted to its dedicated disposable database and isolated local server; run npm run test:e2e",
    );
  }

  return { appUrl, appPort };
}

export function assertE2eEnvironment(environment: NodeJS.ProcessEnv): void {
  getE2eSettings(environment);
}
