import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const terminalStatuses = new Set([
  "Failed",
  "Cancelled",
  "TimedOut",
  "Cancelling",
  "Undeliverable",
  "Terminated",
  "DeliveryTimedOut",
  "ExecutionTimedOut",
  "InvalidPlatform",
  "AccessDenied",
  "NoInstancesInTag",
]);

export function classifySsmDeployResult(expectedSha, invocation) {
  const status = invocation?.Status;
  if (status !== "Success") {
    return {
      disposition: terminalStatuses.has(status) ? "failed" : "pending",
      status: status ?? "Unknown",
      details: invocation?.StatusDetails ?? "",
    };
  }

  if (invocation.ResponseCode !== 0) {
    return {
      disposition: "failed",
      reason: "nonzero_response_code",
      responseCode: invocation.ResponseCode ?? null,
    };
  }

  const output = typeof invocation.StandardOutputContent === "string"
    ? invocation.StandardOutputContent
    : "";
  if (!output.trim()) {
    return { disposition: "failed", reason: "empty_output" };
  }

  const matches = [...output.matchAll(/^DEPLOYED_LIVE_SHA=([0-9a-f]{40})$/gm)];
  const liveSha = matches.at(-1)?.[1] ?? null;
  if (liveSha === expectedSha) return { disposition: "verified", liveSha };
  return {
    disposition: "failed",
    reason: liveSha ? "revision_mismatch" : "missing_revision",
    liveSha,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const expectedSha = process.argv[2] ?? "";
  const input = readFileSync(0, "utf8");
  process.stdout.write(`${JSON.stringify(classifySsmDeployResult(expectedSha, JSON.parse(input)))}\n`);
}
