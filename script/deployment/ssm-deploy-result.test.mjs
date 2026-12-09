import assert from "node:assert/strict";
import test from "node:test";
import { classifySsmDeployResult } from "./ssm-deploy-result.mjs";

const expectedSha = "a".repeat(40);

test("SSM deployment result accepts only the expected live revision", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    ResponseCode: 0,
    StandardOutputContent: `DEPLOYED_LIVE_SHA=${expectedSha}\n`,
  }), {
    disposition: "verified",
    liveSha: expectedSha,
  });
});

test("successful SSM invocation with empty output fails closed", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    ResponseCode: 0,
    StandardOutputContent: "",
  }), {
    disposition: "failed",
    reason: "empty_output",
  });
});

test("successful SSM invocation with a stale revision fails closed", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    ResponseCode: 0,
    StandardOutputContent: `DEPLOYED_LIVE_SHA=${"b".repeat(40)}\n`,
  }), {
    disposition: "failed",
    reason: "revision_mismatch",
    liveSha: "b".repeat(40),
  });
});

test("an SSM success status with a nonzero response code fails", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Success",
    ResponseCode: 4,
    StandardOutputContent: `DEPLOYED_LIVE_SHA=${expectedSha}\n`,
  }), {
    disposition: "failed",
    reason: "nonzero_response_code",
    responseCode: 4,
  });
});

test("terminal SSM failures are not mistaken for pending or successful deployments", () => {
  assert.deepEqual(classifySsmDeployResult(expectedSha, {
    Status: "Failed",
    ResponseCode: 1,
    StatusDetails: "Execution failed",
  }), {
    disposition: "failed",
    status: "Failed",
    details: "Execution failed",
  });
});
