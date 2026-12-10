import assert from "node:assert/strict";
import test from "node:test";
import { deployWithRollback } from "./staging-deployment.mjs";

const previous = { sha: "a".repeat(40), imageId: `sha256:${"1".repeat(64)}` };
const targetSha = "b".repeat(40);

function createHarness(overrides = {}) {
  const calls = [];
  const dependencies = {
    async getLiveState() {
      calls.push("preflight");
      return previous;
    },
    async deploy(sha, priorState) {
      calls.push("deploy");
      assert.equal(sha, targetSha);
      assert.deepEqual(priorState, previous);
    },
    async verify() {
      calls.push("verify");
      return targetSha;
    },
    async smoke() {
      calls.push("smoke");
    },
    async rollback() {
      calls.push("rollback");
    },
    ...overrides,
  };
  return { calls, dependencies };
}

test("deployment verifies the revision before and after smoke tests", async () => {
  const { calls, dependencies } = createHarness();
  const result = await deployWithRollback({ targetSha, ...dependencies });
  assert.deepEqual(result, { previousSha: previous.sha, liveSha: targetSha });
  assert.deepEqual(calls, ["preflight", "deploy", "verify", "smoke", "verify"]);
});

test("a stale live SHA triggers rollback and verifies restoration", async () => {
  let verificationCount = 0;
  const { calls, dependencies } = createHarness({
    async verify() {
      calls.push("verify");
      verificationCount += 1;
      return verificationCount === 1 ? previous.sha : previous.sha;
    },
  });

  await assert.rejects(
    deployWithRollback({ targetSha, ...dependencies }),
    (error) => error.name === "StagingDeploymentRolledBackError" &&
      error.previousSha === previous.sha,
  );
  assert.deepEqual(calls, ["preflight", "deploy", "verify", "rollback", "verify"]);
});

test("smoke test failure triggers rollback and verifies restoration", async () => {
  const { calls, dependencies } = createHarness({
    async smoke() {
      calls.push("smoke");
      throw new Error("smoke failed");
    },
    async verify() {
      calls.push("verify");
      return calls.includes("rollback") ? previous.sha : targetSha;
    },
  });

  await assert.rejects(
    deployWithRollback({ targetSha, ...dependencies }),
    (error) => error.name === "StagingDeploymentRolledBackError" &&
      error.cause.message === "smoke failed",
  );
  assert.deepEqual(calls, ["preflight", "deploy", "verify", "smoke", "rollback", "verify"]);
});

test("empty SSM output represented as a deploy error triggers rollback", async () => {
  const { calls, dependencies } = createHarness({
    async deploy() {
      calls.push("deploy");
      throw new Error("SSM returned empty output");
    },
    async verify() {
      calls.push("verify");
      return previous.sha;
    },
  });

  await assert.rejects(
    deployWithRollback({ targetSha, ...dependencies }),
    (error) => error.name === "StagingDeploymentRolledBackError" &&
      error.cause.message === "SSM returned empty output",
  );
  assert.deepEqual(calls, ["preflight", "deploy", "rollback", "verify"]);
});

test("an unverified rollback is surfaced as an aggregate failure", async () => {
  const { dependencies } = createHarness({
    async smoke() {
      throw new Error("smoke failed");
    },
    async rollback() {
      throw new Error("rollback failed");
    },
  });

  await assert.rejects(
    deployWithRollback({ targetSha, ...dependencies }),
    (error) => error instanceof AggregateError && error.errors.length === 2,
  );
});
