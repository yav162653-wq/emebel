import assert from "node:assert/strict";
import {
  constants,
  createDecipheriv,
  generateKeyPairSync,
  privateDecrypt,
} from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildEncryptedQueryCommand,
  encryptCredentials,
  formatInvocationFailure,
  formatStatusSummary,
  parseDatabaseStatus,
  validateConfiguration,
} from "./staging-smoke-user-diagnostic.mjs";

test("requires the explicitly disabled deploy gate and pinned staging target", () => {
  const configuration = {
    STAGING_AWS_ACCOUNT_ID: "203376972075",
    STAGING_AWS_REGION: "ap-southeast-2",
    STAGING_EC2_INSTANCE_ID: "i-032f85b01a837622e",
    STAGING_DEPLOY_ENABLED: "false",
  };
  assert.deepEqual(validateConfiguration(configuration), {
    account: "203376972075",
    region: "ap-southeast-2",
    instanceId: "i-032f85b01a837622e",
  });
  assert.throws(
    () => validateConfiguration({ ...configuration, STAGING_DEPLOY_ENABLED: "true" }),
    /deploy gate to false/,
  );
  assert.throws(
    () => validateConfiguration({ ...configuration, STAGING_DEPLOY_ENABLED: "" }),
    /deploy gate to false/,
  );
});

test("parses only non-sensitive staging account and password status fields", () => {
  assert.deepEqual(
    parseDatabaseStatus(
      "USER_FOUND=true\nIS_ACTIVE=true\nLOCAL_CREDENTIAL=true\nPASSWORD_MATCH=false\n",
    ),
    { found: true, active: true, localCredential: true, passwordMatch: false },
  );
  assert.deepEqual(
    parseDatabaseStatus(
      "USER_FOUND=false\nIS_ACTIVE=not_applicable\nLOCAL_CREDENTIAL=not_applicable\nPASSWORD_MATCH=not_applicable\n",
    ),
    { found: false, active: null, localCredential: null, passwordMatch: null },
  );
  assert.throws(
    () => parseDatabaseStatus("username=private\n"),
    /invalid status report/,
  );
});

test("formats diagnostic booleans for the restricted workflow summary", () => {
  const report = formatStatusSummary({
    found: true,
    active: false,
    localCredential: true,
    passwordMatch: false,
  });
  assert.match(report, /User found: true/);
  assert.match(report, /Account active: false/);
  assert.match(report, /Local credential present: true/);
  assert.match(report, /Configured password matches: false/);
  assert.doesNotMatch(report, /private-user|password-hash/i);
});

test("reports only safe SSM status metadata on command failure", () => {
  assert.equal(
    formatInvocationFailure({
      Status: "Failed",
      ResponseCode: 1,
      StandardErrorContent: "secret command output",
    }),
    "SSM invocation failed (status=Failed, response_code=1).",
  );
  assert.equal(
    formatInvocationFailure({
      Status: "Failed\npassword=private",
      ResponseCode: "1",
    }),
    "SSM invocation failed (status=unknown, response_code=unknown).",
  );
});

test("encrypts username and password for the ephemeral staging public key", () => {
  const temporaryDirectory = mkdtempSync(join(tmpdir(), "emebel-diagnostic-test-"));
  try {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    const publicKeyPath = join(temporaryDirectory, "public.pem");
    writeFileSync(publicKeyPath, publicKey, { mode: 0o600 });
    const username = "smoke-user-811";
    const password = "never-log-this-password";
    const encrypted = encryptCredentials(username, password, publicKeyPath);

    assert.equal(encrypted.encryptedKey.includes(username), false);
    assert.equal(encrypted.encryptedPayload.includes(username), false);
    assert.equal(encrypted.encryptedPayload.includes(password), false);

    const key = privateDecrypt({
      key: privateKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    }, Buffer.from(encrypted.encryptedKey, "base64"));
    const envelope = JSON.parse(
      Buffer.from(encrypted.encryptedPayload, "base64").toString("utf8"),
    );
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(envelope.iv, "base64"),
    );
    decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, "base64")),
      decipher.final(),
    ]);
    assert.deepEqual(JSON.parse(plaintext.toString("utf8")), { username, password });
    key.fill(0);
    plaintext.fill(0);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test("SSM query command contains encrypted credentials, not plaintext", () => {
  const username = "private-user-47";
  const password = "private-password-47";
  const encryptedKey = Buffer.from("wrapped-key").toString("base64");
  const encryptedPayload = Buffer.from("encrypted-envelope").toString("base64");
  const command = buildEncryptedQueryCommand(
    "/run/emebel-smoke-diagnostic.ABC123",
    encryptedKey,
    encryptedPayload,
  );
  assert.ok(command.includes(encryptedKey));
  assert.ok(command.includes(encryptedPayload));
  assert.equal(command.includes(username), false);
  assert.equal(command.includes(password), false);
  assert.throws(
    () => buildEncryptedQueryCommand("/tmp/not-staging", encryptedKey, encryptedPayload),
    /key path is invalid/,
  );
});
