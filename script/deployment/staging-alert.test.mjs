import assert from "node:assert/strict";
import test from "node:test";
import { createStagingFailureAlert } from "./staging-alert.mjs";

test("staging failure alert points to the exact workflow run and commit", () => {
  const sha = "a".repeat(40);
  assert.deepEqual(createStagingFailureAlert({
    repository: "owner/emebel",
    runId: "123456",
    serverUrl: "https://github.com",
    sha,
  }), {
    title: "Staging deployment failed: aaaaaaa",
    body: [
      "The staging deployment failed or automatic rollback could not be verified.",
      "",
      `- Commit: \`${sha}\``,
      "- Workflow run: https://github.com/owner/emebel/actions/runs/123456",
      "- Target: staging only; production was not targeted.",
      "- Review the workflow output and the configured SSM CloudWatch log group.",
    ].join("\n"),
  });
});

test("staging failure alert rejects invalid run metadata", () => {
  assert.throws(() => createStagingFailureAlert({
    repository: "owner/emebel",
    runId: "123456",
    serverUrl: "https://github.com",
    sha: "not-a-sha",
  }), /Invalid GitHub Actions run metadata/);
});
