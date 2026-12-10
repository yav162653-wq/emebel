import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = fileURLToPath(new URL(".", import.meta.url));
const progressStatuses = new Set(["IN_PROGRESS"]);
const severityNames = ["CRITICAL", "HIGH"];
const scanNotFoundCode = "ScanNotFoundException";
const dockerV2ManifestMediaType = "application/vnd.docker.distribution.manifest.v2+json";

function requiredEnvironment(name, environment) {
  const value = environment[name];
  if (!value) throw new Error(`Required staging scan configuration is missing: ${name}.`);
  return value;
}

function getFindingCounts(scan, imageTag) {
  const counts = scan.imageScanFindings?.findingSeverityCounts;
  if (typeof counts !== "object" || counts === null || Array.isArray(counts)) {
    throw new Error(`ECR returned invalid finding severity counts for image ${imageTag}.`);
  }

  return Object.fromEntries(severityNames.map((severity) => {
    const count = counts[severity] ?? 0;
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error(`ECR returned an invalid ${severity} finding count for image ${imageTag}.`);
    }
    return [severity, count];
  }));
}

function isScanNotFoundException(error) {
  return typeof error === "object" && error !== null && error.code === scanNotFoundCode;
}

export function createEcrScanReadError(stderr) {
  const detail = stderr.trim() || "AWS CLI failed";
  const scanNotFound = detail.includes(`(${scanNotFoundCode})`);
  const error = new Error(
    scanNotFound
      ? `ECR scan results are not available yet: ${detail}`
      : `Could not read the ECR image scan: ${detail}.`,
  );
  if (scanNotFound) error.code = scanNotFoundCode;
  return error;
}

export function requireDockerV2Manifest(imageTag, mediaType) {
  if (mediaType !== dockerV2ManifestMediaType) {
    throw new Error(
      `ECR image ${imageTag} must use ${dockerV2ManifestMediaType}; received ${mediaType || "no manifest media type"}.`,
    );
  }
}

export async function waitForCleanImageScan({
  imageTag,
  getImageScan,
  timeoutMs = 15 * 60 * 1000,
  pollIntervalMs = 15 * 1000,
  now = Date.now,
  sleep = (milliseconds) => new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds)),
}) {
  if (!/^[A-Za-z0-9._-]+$/.test(imageTag)) {
    throw new TypeError("An ECR image tag is required.");
  }
  if (typeof getImageScan !== "function") {
    throw new TypeError("An ECR image scan reader is required.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 ||
      !Number.isSafeInteger(pollIntervalMs) || pollIntervalMs <= 0) {
    throw new TypeError("ECR scan timeout and poll interval must be positive integers.");
  }

  const deadline = now() + timeoutMs;
  const waitForNextCheck = async () => {
    const remainingMs = deadline - now();
    if (remainingMs <= 0) {
      throw new Error(`Timed out waiting for ECR scan completion for image ${imageTag}.`);
    }
    await sleep(Math.min(pollIntervalMs, remainingMs));
  };

  while (true) {
    if (now() >= deadline) {
      throw new Error(`Timed out waiting for ECR scan completion for image ${imageTag}.`);
    }

    let scan;
    try {
      scan = await getImageScan();
    } catch (error) {
      if (!isScanNotFoundException(error)) throw error;
      await waitForNextCheck();
      continue;
    }

    if (now() >= deadline) {
      throw new Error(`Timed out waiting for ECR scan completion for image ${imageTag}.`);
    }

    const status = scan.imageScanStatus?.status;

    if (progressStatuses.has(status)) {
      await waitForNextCheck();
      continue;
    }

    if (status !== "COMPLETE") {
      throw new Error(`ECR scan for image ${imageTag} ended with status ${status ?? "missing"}.`);
    }

    const counts = getFindingCounts(scan, imageTag);
    if (counts.CRITICAL > 0 || counts.HIGH > 0) {
      throw new Error(
        `ECR scan blocked image ${imageTag}: ${counts.CRITICAL} Critical and ${counts.HIGH} High findings.`,
      );
    }

    return counts;
  }
}

function readImageScan({ region, repositoryName, imageTag }) {
  const result = spawnSync("aws", [
    "ecr",
    "describe-image-scan-findings",
    "--region",
    region,
    "--repository-name",
    repositoryName,
    "--image-id",
    `imageTag=${imageTag}`,
    "--output",
    "json",
  ], {
    cwd: resolve(scriptDirectory, "../.."),
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });

  if (result.error) {
    throw new Error(`Could not read the ECR image scan: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw createEcrScanReadError(result.stderr);
  }

  try {
    return JSON.parse(result.stdout);
  } catch (error) {
    throw new Error("AWS CLI returned invalid JSON for the ECR image scan.", { cause: error });
  }
}

function readImageManifestMediaType({ region, repositoryName, imageTag }) {
  const result = spawnSync("aws", [
    "ecr",
    "describe-images",
    "--region",
    region,
    "--repository-name",
    repositoryName,
    "--image-ids",
    `imageTag=${imageTag}`,
    "--query",
    "imageDetails[0].imageManifestMediaType",
    "--output",
    "text",
  ], {
    cwd: resolve(scriptDirectory, "../.."),
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });

  if (result.error) {
    throw new Error(`Could not read the ECR image manifest type: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = result.stderr.trim() || "AWS CLI failed";
    throw new Error(`Could not read the ECR image manifest type: ${detail}.`);
  }

  const mediaType = result.stdout.trim();
  return mediaType === "None" ? "" : mediaType;
}

export async function runEcrImageScanGate(environment = process.env) {
  const region = requiredEnvironment("STAGING_AWS_REGION", environment);
  const accountId = requiredEnvironment("STAGING_AWS_ACCOUNT_ID", environment);
  const repositoryUri = requiredEnvironment("STAGING_ECR_REPOSITORY_URI", environment);
  const repositoryMatch = repositoryUri.match(
    /^([0-9]{12})\.dkr\.ecr\.([a-z0-9-]+)\.amazonaws\.com\/([a-z0-9]+(?:[._/-][a-z0-9]+)*)$/,
  );
  if (!repositoryMatch ||
      repositoryMatch[1] !== accountId ||
      repositoryMatch[2] !== region) {
    throw new Error("The staging ECR repository URI does not match the configured account and region.");
  }

  const repositoryName = repositoryMatch[3];
  const imageTags = [
    requiredEnvironment("APP_IMAGE_TAG", environment),
    requiredEnvironment("MIGRATION_IMAGE_TAG", environment),
  ];

  for (const imageTag of imageTags) {
    const mediaType = readImageManifestMediaType({ region, repositoryName, imageTag });
    requireDockerV2Manifest(imageTag, mediaType);

    const counts = await waitForCleanImageScan({
      imageTag,
      getImageScan: () => readImageScan({ region, repositoryName, imageTag }),
    });
    console.log(
      `ECR scan passed for ${imageTag}: ${counts.CRITICAL} Critical, ${counts.HIGH} High findings.`,
    );
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  runEcrImageScanGate().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
