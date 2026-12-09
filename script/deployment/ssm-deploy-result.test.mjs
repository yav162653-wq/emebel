import assert from "node:assert/strict";
import test from "node:test";
import { classifySsmDeployResult } from "./ssm-deploy-result.mjs";

const expectedSha = "a".repeat(40);

test("SSM deployment result accepts only the expected live revision", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    StandardOutputContent: `DEPLOYED_LIVE_SHA=${expectedSha}\n`,
  }), {
    disposition: "verified",
    liveSha: expectedSha,
  });
});

test("successful SSM invocation with empty output requests a full deploy retry", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    StandardOutputContent: "",
  }), {
    disposition: "retry",
    reason: "missing_revision",
    liveSha: null,
  });
});

test("successful SSM invocation with a stale revision requests a full deploy retry", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    StandardOutputContent: `DEPLOYED_LIVE_SHA=${"b".repeat(40)}\n`,
  }), {
    disposition: "retry",
    reason: "revision_mismatch",
    liveSha: "b".repeat(40),
  });
});

test("terminal SSM failures are not mistaken for pending or successful deployments", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Failed",
    StatusDetails: "Execution failed",
  }), {
    disposition: "failed",
    status: "Failed",
    details: "Execution failed",
  });
});
