import { constants, createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const usernamePattern = /^[a-z0-9][a-z0-9_.-]{2,49}$/;
const cipherPattern = /^[A-Za-z0-9+/]+={0,2}$/;
const scriptDirectory = fileURLToPath(new URL(".", import.meta.url));

class DiagnosticError extends Error {}

export function formatInvocationFailure(invocation) {
  const status = typeof invocation.Status === "string" &&
      /^[A-Za-z]+$/.test(invocation.Status)
    ? invocation.Status
    : "unknown";
  const responseCode = Number.isInteger(invocation.ResponseCode)
    ? invocation.ResponseCode
    : "unknown";
  return `SSM invocation failed (status=${status}, response_code=${responseCode}).`;
}

export function parseDatabaseStatus(output) {
  const found = output.match(/^USER_FOUND=(true|false)$/m)?.[1];
  const active = output.match(/^IS_ACTIVE=(true|false|not_applicable)$/m)?.[1];
  const credential = output.match(/^LOCAL_CREDENTIAL=(true|false|not_applicable)$/m)?.[1];
  const passwordMatch = output.match(/^PASSWORD_MATCH=(true|false|not_applicable)$/m)?.[1];
  if (!found || !active || !credential || !passwordMatch) {
    throw new DiagnosticError("The staging database diagnostic returned an invalid status report.");
  }
  return {
    found: found === "true",
    active: active === "true" ? true : active === "false" ? false : null,
    localCredential: credential === "true" ? true : credential === "false" ? false : null,
    passwordMatch: passwordMatch === "true"
      ? true
      : passwordMatch === "false"
        ? false
        : null,
  };
}

export function formatStatusSummary(status) {
  return [
    "## Staging smoke-user diagnostic",
    "",
    `- User found: ${status.found}`,
    `- Account active: ${status.active ?? "not_applicable"}`,
    `- Local credential present: ${status.localCredential ?? "not_applicable"}`,
    `- Configured password matches: ${status.passwordMatch ?? "not_applicable"}`,
    "",
  ].join("\n");
}

export function encryptCredentials(username, password, publicKeyPath) {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const plaintext = Buffer.from(JSON.stringify({ username, password }), "utf8");
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const wrappedKey = publicEncrypt({
      key: readFileSync(publicKeyPath),
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    }, key);
    const encryptedPayload = Buffer.from(JSON.stringify({
      iv: iv.toString("base64"),
      authTag: cipher.getAuthTag().toString("base64"),
      ciphertext: ciphertext.toString("base64"),
    }), "utf8").toString("base64");
    return {
      encryptedKey: wrappedKey.toString("base64"),
      encryptedPayload,
    };
  } finally {
    key.fill(0);
    plaintext.fill(0);
  }
}

export function buildEncryptedQueryCommand(keyDirectory, encryptedKey, encryptedPayload) {
  if (!/^\/run\/emebel-smoke-diagnostic\.[A-Za-z0-9]+$/.test(keyDirectory)) {
    throw new DiagnosticError("The temporary staging diagnostic key path is invalid.");
  }
  if (!cipherPattern.test(encryptedKey) || !cipherPattern.test(encryptedPayload)) {
    throw new DiagnosticError("The encrypted diagnostic input is invalid.");
  }
  const remoteScript = readFileSync(
    join(scriptDirectory, "staging-smoke-user-diagnostic-remote.sh"),
    "utf8",
  );
  const encodedScript = Buffer.from(remoteScript).toString("base64");
  return `printf '%s' '${encodedScript}' | base64 --decode | sudo -n bash -s -- '${keyDirectory}' '${encryptedKey}' '${encryptedPayload}'`;
}

function runProcess(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    ...options,
  });
  if (result.error || result.status !== 0) {
    const code = result.error?.code ?? result.status ?? "unknown";
    throw new DiagnosticError(`${command} failed (exit_code=${code}).`);
  }
  return result.stdout;
}

function sendSsmCommand({ region, instanceId, comment, command, temporaryDirectory }) {
  const requestPath = join(temporaryDirectory, "ssm-request.json");
  const input = {
    InstanceIds: [instanceId],
    DocumentName: "AWS-RunShellScript",
    Parameters: { commands: [command], executionTimeout: ["180"] },
    TimeoutSeconds: 240,
    Comment: comment,
  };
  writeFileSync(requestPath, JSON.stringify(input), { mode: 0o600 });
  const output = runProcess("aws", [
    "ssm",
    "send-command",
    "--region",
    region,
    "--cli-input-json",
    `file://${requestPath}`,
    "--output",
    "json",
  ]);
  let response;
  try {
    response = JSON.parse(output);
  } catch {
    throw new DiagnosticError("SSM SendCommand returned invalid response data.");
  }
  const commandId = response?.Command?.CommandId;
  if (typeof commandId !== "string" || !/^[0-9a-f-]{36}$/.test(commandId)) {
    throw new DiagnosticError("AWS Systems Manager did not return a valid diagnostic command ID.");
  }
  return commandId;
}

function readInvocation({ region, instanceId, commandId }) {
  const result = spawnSync("aws", [
    "ssm",
    "get-command-invocation",
    "--region",
    region,
    "--command-id",
    commandId,
    "--instance-id",
    instanceId,
    "--plugin-name",
    "aws:runShellScript",
    "--output",
    "json",
  ], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });
  if (result.error) {
    throw new DiagnosticError("Could not start SSM GetCommandInvocation.");
  }
  if (result.status !== 0) {
    if (result.stderr.includes("InvocationDoesNotExist")) return null;
    throw new DiagnosticError(`SSM GetCommandInvocation failed (exit_code=${result.status}).`);
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new DiagnosticError("SSM GetCommandInvocation returned invalid response data.");
  }
}

async function waitForSsmCommand(target) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const invocation = readInvocation(target);
    if (!invocation || ["Pending", "InProgress", "Delayed"].includes(invocation.Status)) {
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      continue;
    }
    if (invocation.Status !== "Success" || invocation.ResponseCode !== 0) {
      throw new DiagnosticError(formatInvocationFailure(invocation));
    }
    return invocation.StandardOutputContent ?? "";
  }
  throw new DiagnosticError("Timed out waiting for the staging database diagnostic command.");
}

function requiredEnvironment(environment, name) {
  const value = environment[name];
  if (!value) throw new DiagnosticError(`Required staging diagnostic setting is missing: ${name}.`);
  return value;
}

export function validateConfiguration(environment) {
  const account = requiredEnvironment(environment, "STAGING_AWS_ACCOUNT_ID");
  const region = requiredEnvironment(environment, "STAGING_AWS_REGION");
  const instanceId = requiredEnvironment(environment, "STAGING_EC2_INSTANCE_ID");
  if (
    account !== "203376972075" ||
    region !== "ap-southeast-2" ||
    instanceId !== "i-032f85b01a837622e"
  ) {
    throw new DiagnosticError("The diagnostic target is not the approved staging environment.");
  }
  if (environment.STAGING_DEPLOY_ENABLED !== "false") {
    throw new DiagnosticError("Set the staging deploy gate to false before running the diagnostic.");
  }
  return { account, region, instanceId };
}

export async function runStagingSmokeUserDiagnostic(environment = process.env) {
  const target = validateConfiguration(environment);
  const summaryPath = requiredEnvironment(environment, "GITHUB_STEP_SUMMARY");
  const artifactDirectory = requiredEnvironment(environment, "RUNNER_TEMP");
  const username = requiredEnvironment(environment, "STAGING_SMOKE_USERNAME");
  const password = requiredEnvironment(environment, "STAGING_SMOKE_PASSWORD");
  if (!usernamePattern.test(username.trim().toLowerCase())) {
    throw new DiagnosticError("The staging smoke username is invalid.");
  }

  const temporaryDirectory = mkdtempSync(join(tmpdir(), "emebel-staging-user-diagnostic-"));
  let keyDirectory;
  let phase = "preparing the temporary staging key";
  try {
    const preparation = sendSsmCommand({
      ...target,
      comment: "eMebel staging smoke-user diagnostic: prepare",
      command: [
        "set -eu",
        "sudo -n bash -c 'find /run -maxdepth 1 -type d -name \"emebel-smoke-diagnostic.*\" -mmin +10 -exec rm -rf -- {} + 2>/dev/null || true'",
        "sudo -n bash -c 'set -euo pipefail; key_dir=\"$(mktemp -d /run/emebel-smoke-diagnostic.XXXXXX)\"; chmod 700 \"$key_dir\"; openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out \"$key_dir/private.pem\" >/dev/null 2>&1; chmod 600 \"$key_dir/private.pem\"; printf \"KEY_DIR=%s\\n\" \"$key_dir\"; openssl pkey -in \"$key_dir/private.pem\" -pubout'",
      ].join("\n"),
      temporaryDirectory,
    });
    const preparationOutput = await waitForSsmCommand({
      ...target,
      commandId: preparation,
    });
    phase = "validating the temporary staging key";
    keyDirectory = preparationOutput.match(/^KEY_DIR=(\/run\/emebel-smoke-diagnostic\.[A-Za-z0-9]+)$/m)?.[1];
    const publicKeyMatch = preparationOutput.match(
      /-----BEGIN PUBLIC KEY-----[\s\S]+?-----END PUBLIC KEY-----/,
    )?.[0];
    if (!keyDirectory || !publicKeyMatch) {
      throw new DiagnosticError("The staging instance did not return the temporary diagnostic public key.");
    }

    phase = "encrypting credentials for the staging instance";
    const publicKeyPath = join(temporaryDirectory, "diagnostic-public.pem");
    writeFileSync(publicKeyPath, `${publicKeyMatch}\n`, { mode: 0o600 });
    const { encryptedKey, encryptedPayload } = encryptCredentials(
      username.trim().toLowerCase(),
      password,
      publicKeyPath,
    );
    const queryCommand = buildEncryptedQueryCommand(
      keyDirectory,
      encryptedKey,
      encryptedPayload,
    );
    phase = "submitting the encrypted read-only query";
    const queryId = sendSsmCommand({
      ...target,
      comment: "eMebel staging smoke-user diagnostic: query",
      command: queryCommand,
      temporaryDirectory,
    });
    phase = "waiting for the read-only staging database query";
    const queryOutput = await waitForSsmCommand({ ...target, commandId: queryId });
    phase = "validating the query status";
    const databaseStatus = parseDatabaseStatus(queryOutput);
    phase = "writing the restricted status report";
    const report = formatStatusSummary(databaseStatus);
    appendFileSync(summaryPath, report, { mode: 0o600 });
    writeFileSync(join(artifactDirectory, "staging-smoke-user-diagnostic.md"), report, {
      mode: 0o600,
    });
  } catch (error) {
    const detail = error instanceof DiagnosticError ? ` ${error.message}` : " Operation failed.";
    throw new DiagnosticError(`Diagnostic failed while ${phase}.${detail}`);
  } finally {
    try {
      if (keyDirectory) {
        const cleanupCommand = sendSsmCommand({
          ...target,
          comment: "eMebel staging smoke-user diagnostic: cleanup",
          command: `sudo -n rm -rf -- '${keyDirectory}'`,
          temporaryDirectory,
        });
        await waitForSsmCommand({ ...target, commandId: cleanupCommand });
      } else {
        phase = "cleaning up the temporary staging key";
      }
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runStagingSmokeUserDiagnostic().catch((error) => {
    const detail = error instanceof DiagnosticError ? error.message : "Unexpected local error.";
    console.error(`Staging smoke-user diagnostic failed. ${detail}`);
    process.exitCode = 1;
  });
}
