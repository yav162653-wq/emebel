import assert from "node:assert/strict";
import test from "node:test";
import {
  assertE2eEnvironment,
  E2E_DATABASE_URL,
  getE2eSettings,
} from "./e2e-safety";

function safeEnvironment(): NodeJS.ProcessEnv {
  const appPort = "55001";
  const appUrl = `http://127.0.0.1:${appPort}`;
  return {
    E2E_TEST_RUN: "true",
    E2E_DATABASE_URL,
    DATABASE_URL: E2E_DATABASE_URL,
    MIGRATION_DATABASE_URL: E2E_DATABASE_URL,
    E2E_APP_PORT: appPort,
    E2E_APP_URL: appUrl,
    APP_ORIGIN: appUrl,
    PORT: appPort,
  };
}

test("accepts only the dedicated E2E database and app origin", () => {
  assert.deepEqual(getE2eSettings(safeEnvironment()), {
    appUrl: "http://127.0.0.1:55001",
    appPort: 55001,
  });
});

test("rejects E2E runs not started by the disposable test runner", () => {
  const environment = safeEnvironment();
  delete environment.E2E_TEST_RUN;

  assert.throws(() => assertE2eEnvironment(environment), /dedicated disposable database/);
});

test("rejects a development or production database URL", () => {
  const environment = safeEnvironment();
  environment.DATABASE_URL = "postgresql://localhost/emebel_dev";

  assert.throws(() => assertE2eEnvironment(environment), /dedicated disposable database/);
});

test("rejects a different application origin or server port", () => {
  const wrongOrigin = safeEnvironment();
  wrongOrigin.APP_ORIGIN = "http://127.0.0.1:5000";
  assert.throws(() => assertE2eEnvironment(wrongOrigin), /dedicated disposable database/);

  const wrongPort = safeEnvironment();
  wrongPort.PORT = "5000";
  assert.throws(() => assertE2eEnvironment(wrongPort), /dedicated disposable database/);
});

test("accepts an OS-assigned port below the former E2E range", () => {
  const environment = safeEnvironment();
  environment.E2E_APP_PORT = "40000";
  environment.E2E_APP_URL = "http://127.0.0.1:40000";
  environment.APP_ORIGIN = "http://127.0.0.1:40000";
  environment.PORT = "40000";

  assert.deepEqual(getE2eSettings(environment), {
    appUrl: "http://127.0.0.1:40000",
    appPort: 40000,
  });
});
