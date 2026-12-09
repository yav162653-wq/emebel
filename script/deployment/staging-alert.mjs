import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function createStagingFailureAlert({
  repository,
  runId,
  serverUrl,
  sha,
}) {
  if (!/^[^/]+\/[^/]+$/.test(repository) ||
      !/^[0-9]+$/.test(runId) ||
      !/^https:\/\/[^/]+$/.test(serverUrl) ||
      !/^[0-9a-f]{40}$/.test(sha)) {
    throw new TypeError("Invalid GitHub Actions run metadata for staging alert.");
  }

  const runUrl = `${serverUrl}/${repository}/actions/runs/${runId}`;
  return {
    title: `Staging deployment failed: ${sha.slice(0, 7)}`,
    body: [
      "The staging deployment failed or automatic rollback could not be verified.",
      "",
      `- Commit: \`${sha}\``,
      `- Workflow run: ${runUrl}`,
      "- Target: staging only; production was not targeted.",
      "- Review the workflow output and the configured SSM CloudWatch log group.",
    ].join("\n"),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_SERVER_URL, DEPLOY_SHA } = process.env;
  const alert = createStagingFailureAlert({
    repository: GITHUB_REPOSITORY ?? "",
    runId: GITHUB_RUN_ID ?? "",
    serverUrl: GITHUB_SERVER_URL ?? "",
    sha: DEPLOY_SHA ?? "",
  });
  process.stdout.write(`${JSON.stringify(alert)}\n`);
}
