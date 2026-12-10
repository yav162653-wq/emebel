import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const shaPattern = /^[0-9a-f]{40}$/;
const imageIdPattern = /^sha256:[0-9a-f]{64}$/;
const scriptDirectory = fileURLToPath(new URL(".", import.meta.url));

export async function deployWithRollback({
  targetSha,
  getLiveState,
  deploy,
  verify,
  smoke,
  rollback,
}) {
  if (!shaPattern.test(targetSha)) throw new TypeError("A full deployment SHA is required.");
  const previous = await getLiveState();
  if (!previous || !shaPattern.test(previous.sha) || !imageIdPattern.test(previous.imageId)) {
    throw new Error("The current staging revision or image ID could not be verified; deployment was not started.");
  }

  let step = "deployment";
  try {
    await deploy(targetSha, previous);

    step = "live revision verification";
    let liveSha = await verify();
    if (liveSha !== targetSha) {
      throw new Error(`Live revision verification failed: expected ${targetSha}, received ${liveSha ?? "no revision"}.`);
    }

    step = "staging smoke tests";
    await smoke();

    step = "post-smoke revision verification";
    liveSha = await verify();
    if (liveSha !== targetSha) {
      throw new Error(`Live revision changed after smoke tests: expected ${targetSha}, received ${liveSha ?? "no revision"}.`);
    }

    return { previousSha: previous.sha, liveSha };
  } catch (deploymentError) {
    try {
      await rollback(previous);
      const rolledBackSha = await verify();
      if (rolledBackSha !== previous.sha) {
        throw new Error(`Rollback revision verification failed: expected ${previous.sha}, received ${rolledBackSha ?? "no revision"}.`);
      }
    } catch (rollbackError) {
      throw new AggregateError(
        [deploymentError, rollbackError],
        `Staging ${step} failed and automatic rollback could not be verified.`,
      );
    }

    const error = new Error(
      `Staging ${step} failed; automatic rollback restored revision ${previous.sha}.`,
      { cause: deploymentError },
    );
    error.name = "StagingDeploymentRolledBackError";
    error.previousSha = previous.sha;
    throw error;
  }
}

function requiredEnvironment(name, environment) {
  const value = environment[name];
  if (!value) throw new Error(`Required GitHub Actions configuration is missing: ${name}.`);
  return value;
}

function invokeSsm({
  region,
  instanceId,
  logGroup,
  script,
  marker,
  expectedSha,
  comment,
  remoteEnvironment = [],
}) {
  const result = spawnSync("bash", [
    resolve(scriptDirectory, "run-ssm-command.sh"),
    region,
    instanceId,
    logGroup,
    "2400",
    resolve(scriptDirectory, script),
    marker,
    expectedSha,
    comment,
    ...remoteEnvironment,
  ], {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });

  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw new Error(`Could not run the SSM command helper: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`SSM ${comment} failed with helper exit code ${result.status}.`);
  }
  if (!result.stdout.trim()) throw new Error(`SSM ${comment} returned empty output.`);
  process.stdout.write(result.stdout);
  return result.stdout;
}

function parseLiveState(output) {
  const sha = output.match(/^LIVE_SHA=([0-9a-f]{40})$/m)?.[1];
  const imageId = output.match(/^LIVE_IMAGE_ID=(sha256:[0-9a-f]{64})$/m)?.[1];
  if (!sha || !imageId) throw new Error("SSM staging preflight did not return a valid live SHA and image ID.");
  return { sha, imageId };
}

export async function runStagingDeployment(environment = process.env) {
  const targetSha = environment.DEPLOY_SHA ?? "";
  if (!shaPattern.test(targetSha)) throw new Error("The tested deployment commit is not a full SHA.");

  const region = requiredEnvironment("STAGING_AWS_REGION", environment);
  const instanceId = requiredEnvironment("STAGING_EC2_INSTANCE_ID", environment);
  const accountId = requiredEnvironment("STAGING_AWS_ACCOUNT_ID", environment);
  const repositoryUri = requiredEnvironment("STAGING_ECR_REPOSITORY_URI", environment);
  const logGroup = requiredEnvironment("STAGING_DEPLOY_LOG_GROUP", environment);
  const runId = requiredEnvironment("GITHUB_RUN_ID", environment);
  const runAttempt = requiredEnvironment("GITHUB_RUN_ATTEMPT", environment);
  const releaseId = requiredEnvironment("DEPLOY_RELEASE_ID", environment);
  const appImageTag = requiredEnvironment("APP_IMAGE_TAG", environment);
  const migrationImageTag = requiredEnvironment("MIGRATION_IMAGE_TAG", environment);
  const baseUrl = requiredEnvironment("STAGING_BASE_URL", environment);
  const username = requiredEnvironment("STAGING_SMOKE_USERNAME", environment);
  const password = requiredEnvironment("STAGING_SMOKE_PASSWORD", environment);
  const ecrRepository = repositoryUri.match(
    /^([0-9]{12})\.dkr\.ecr\.([a-z0-9-]+)\.amazonaws\.com\/([a-z0-9]+(?:[._/-][a-z0-9]+)*)$/,
  );

  if (!/^[0-9]{12}$/.test(accountId) ||
      !/^[a-z0-9-]+$/.test(region) ||
      !/^i-[0-9a-f]+$/.test(instanceId) ||
      !ecrRepository ||
      ecrRepository[1] !== accountId ||
      ecrRepository[2] !== region ||
      releaseId !== `${targetSha}-${runId}-${runAttempt}` ||
      appImageTag !== `sha-${targetSha}-${runId}-${runAttempt}` ||
      migrationImageTag !== `migrate-${targetSha}-${runId}-${runAttempt}`) {
    throw new Error("Staging account, region, instance, or ECR repository configuration is invalid.");
  }

  const ssm = ({ script, marker, expectedSha, comment, remoteEnvironment = [] }) =>
    invokeSsm({
      region,
      instanceId,
      logGroup,
      script,
      marker,
      expectedSha,
      comment: `eMebel staging ${runId} ${comment}`,
      remoteEnvironment,
    });

  const result = await deployWithRollback({
    targetSha,
    getLiveState: async () => parseLiveState(ssm({
      script: "read-staging-state.sh",
      marker: "LIVE_SHA",
      expectedSha: "-",
      comment: "preflight",
    })),
    deploy: async (sha, previous) => {
      ssm({
        script: "deploy-staging-remote.sh",
        marker: "DEPLOYED_LIVE_SHA",
        expectedSha: sha,
        comment: "deploy",
        remoteEnvironment: [
          `DEPLOY_SHA=${sha}`,
          `DEPLOY_RELEASE_ID=${releaseId}`,
          `APP_IMAGE_TAG=${appImageTag}`,
          `MIGRATION_IMAGE_TAG=${migrationImageTag}`,
          `PREVIOUS_SHA=${previous.sha}`,
          `PREVIOUS_IMAGE_ID=${previous.imageId}`,
          `STAGING_AWS_ACCOUNT_ID=${accountId}`,
          `AWS_REGION=${region}`,
          `STAGING_ECR_REPOSITORY_URI=${repositoryUri}`,
        ],
      });
    },
    verify: async () => parseLiveState(ssm({
      script: "read-staging-state.sh",
      marker: "LIVE_SHA",
      expectedSha: "-",
      comment: "revision-verify",
    })).sha,
    smoke: async () => {
      const { runStagingSmoke } = await import("./staging-smoke.mjs");
      await runStagingSmoke({ baseUrl, username, password });
    },
    rollback: async (previous) => {
      ssm({
        script: "rollback-staging-remote.sh",
        marker: "DEPLOYED_LIVE_SHA",
        expectedSha: previous.sha,
        comment: "rollback",
        remoteEnvironment: [
          `DEPLOY_SHA=${targetSha}`,
          `DEPLOY_RELEASE_ID=${releaseId}`,
          `PREVIOUS_SHA=${previous.sha}`,
          `PREVIOUS_IMAGE_ID=${previous.imageId}`,
          `MIGRATION_IMAGE_TAG=${migrationImageTag}`,
          `STAGING_ECR_REPOSITORY_URI=${repositoryUri}`,
        ],
      });
    },
  });

  console.log(`Staging deployment verified: ${result.liveSha}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runStagingDeployment().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
