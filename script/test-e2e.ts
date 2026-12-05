import { randomUUID } from "node:crypto";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  E2E_APP_PORT_MAX,
  E2E_APP_PORT_MIN,
  E2E_DATABASE_URL,
} from "./e2e-safety";

const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const composeFile = join(projectRoot, "docker-compose.e2e.yml");
const projectName = `emebel-e2e-${randomUUID().replace(/-/g, "").slice(0, 12)}`;
const databasePort = 55438;
const databaseUrl = E2E_DATABASE_URL;
let composeAttempted = false;
let composeEnvDirectory: string | undefined;
let composeEnvFile: string | undefined;
let runnerEnvironment: NodeJS.ProcessEnv = process.env;

function run(
  command: "docker" | "npm",
  args: string[],
  environment: NodeJS.ProcessEnv,
  operation: string,
): void {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    env: environment,
    stdio: "inherit",
    shell: process.platform === "win32" && command === "npm",
  });
  if (result.error) {
    throw new Error(`${operation} could not start.`);
  }
  if (result.status !== 0) {
    throw new Error(`${operation} failed; exit code ${result.status ?? "unknown"}.`);
  }
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolvePromise, rejectPromise) => {
    const listener = createServer();
    listener.once("error", () => {
      resolvePromise(false);
    });
    listener.listen(port, "127.0.0.1", () => {
      listener.close((error) => {
        if (error) rejectPromise(error);
        else resolvePromise(true);
      });
    });
  });
}

function getAvailableAppPort(): Promise<number> {
  return new Promise((resolvePromise, rejectPromise) => {
    const listener = createServer();
    listener.once("error", rejectPromise);
    listener.listen(0, "127.0.0.1", () => {
      const address = listener.address();
      if (!address || typeof address === "string") {
        listener.close();
        rejectPromise(new Error("Could not allocate an isolated E2E app port."));
        return;
      }
      const { port } = address;
      listener.close((error) => {
        if (error) rejectPromise(error);
        else if (port < E2E_APP_PORT_MIN || port > E2E_APP_PORT_MAX) {
          rejectPromise(new Error("The operating system selected a port outside the E2E range."));
        } else resolvePromise(port);
      });
    });
  });
}

function createRunnerEnvironment(appPort: number): NodeJS.ProcessEnv {
  const appUrl = `http://127.0.0.1:${appPort}`;
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(([name]) =>
        !/(SECRET|TOKEN|PASSWORD|CREDENTIAL|PRIVATE|API[_-]?KEY|ACCESS[_-]?KEY|AUTH|SESSION|COOKIE|PROXY)/i.test(name),
      ),
    ),
    NODE_ENV: "test",
    DATABASE_URL: databaseUrl,
    MIGRATION_DATABASE_URL: databaseUrl,
    E2E_DATABASE_URL: databaseUrl,
    E2E_TEST_RUN: "true",
    E2E_APP_URL: appUrl,
    E2E_APP_PORT: String(appPort),
    APP_ORIGIN: appUrl,
    PORT: String(appPort),
    SESSION_SECRET: "e2e-session-secret-for-local-tests-only",
    DOTENV_CONFIG_PATH: join(tmpdir(), `${projectName}-no-dotenv`),
    SEED_DEMO_DATA: "false",
    METRICS_TOKEN: "",
    AUTH_EMAIL_FROM: "",
    RESEND_API_KEY: "",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    GITHUB_CLIENT_ID: "",
    GITHUB_CLIENT_SECRET: "",
    TELEGRAM_CLIENT_ID: "",
    TELEGRAM_CLIENT_SECRET: "",
    SHOPIFY_SHOP_DOMAIN: "",
    SHOPIFY_STOREFRONT_ACCESS_TOKEN: "",
    SHOPIFY_ADMIN_ACCESS_TOKEN: "",
    OTEL_EXPORTER_OTLP_ENDPOINT: "",
    INITIAL_ADMIN_USERNAME: "",
    INITIAL_ADMIN_NAME: "",
    INITIAL_ADMIN_PASSWORD_FILE: "",
    INITIAL_ADMIN_PASSWORD_SOURCE: "",
  };
}

async function runE2e(): Promise<void> {
  if (!await isPortAvailable(databasePort)) {
    throw new Error(
      `Disposable E2E database port ${databasePort} is already in use; E2E stopped safely.`,
    );
  }
  const appPort = await getAvailableAppPort();
  runnerEnvironment = createRunnerEnvironment(appPort);

  composeEnvDirectory = mkdtempSync(join(tmpdir(), `${projectName}-compose-`));
  composeEnvFile = join(composeEnvDirectory, "empty.env");
  writeFileSync(composeEnvFile, "", { flag: "wx" });

  const composeArgs = [
    "compose",
    "--project-name", projectName,
    "--env-file", composeEnvFile,
    "-f", composeFile,
  ];

  composeAttempted = true;
  run("docker", [...composeArgs, "up", "--detach", "--wait"], runnerEnvironment,
    "Disposable E2E database startup");
  run("npm", ["exec", "--", "prisma", "generate"], runnerEnvironment,
    "Prisma client generation");
  run("npm", ["exec", "--", "prisma", "migrate", "deploy"], runnerEnvironment,
    "E2E database migrations");
  run("npm", ["exec", "--", "prisma", "migrate", "status"], runnerEnvironment,
    "E2E migration status check");
  run("npm", ["run", "db:seed"], { ...runnerEnvironment, SEED_DEMO_DATA: "true" },
    "Disposable E2E database seed");
  run("npm", ["exec", "--", "playwright", "test"], runnerEnvironment,
    "Playwright E2E suite");
}

try {
  await runE2e();
} catch (error) {
  console.error(error instanceof Error ? error.message : "E2E runner failed.");
  process.exitCode = 1;
} finally {
  if (composeAttempted && composeEnvFile) {
    const result = spawnSync("docker", [
      "compose",
      "--project-name", projectName,
      "--env-file", composeEnvFile,
      "-f", composeFile,
      "down",
      "--remove-orphans",
    ], {
      cwd: projectRoot,
      env: runnerEnvironment,
      stdio: "inherit",
    });
    if (result.error || result.status !== 0) {
      console.error("Could not clean up the isolated E2E Compose project.");
      process.exitCode = 1;
    }
  }
  if (composeEnvFile) unlinkSync(composeEnvFile);
  if (composeEnvDirectory) rmdirSync(composeEnvDirectory);
}
