import assert from "node:assert/strict";
import test from "node:test";
import {
  createEcrScanReadError,
  requireDockerV2Manifest,
  waitForCleanImageScan,
} from "./ecr-image-scan.mjs";

const imageTag = "sha-abcdef123456";
const dockerV2ManifestMediaType = "application/vnd.docker.distribution.manifest.v2+json";

test("accepts the Docker v2 single-image manifest required by ECR Basic scanning", () => {
  assert.doesNotThrow(() => requireDockerV2Manifest(imageTag, dockerV2ManifestMediaType));
});

test("rejects OCI image indexes before waiting for scan findings", () => {
  assert.throws(
    () => requireDockerV2Manifest(imageTag, "application/vnd.oci.image.index.v1+json"),
    /must use application\/vnd\.docker\.distribution\.manifest\.v2\+json/,
  );
});

test("waits for scan completion and accepts images without Critical or High findings", async () => {
  const statuses = [
    { imageScanStatus: { status: "IN_PROGRESS" } },
    {
      imageScanStatus: { status: "COMPLETE" },
      imageScanFindings: { findingSeverityCounts: { MEDIUM: 2, LOW: 1 } },
    },
  ];
  const waits = [];
  const counts = await waitForCleanImageScan({
    imageTag,
    getImageScan: async () => statuses.shift(),
    sleep: async (milliseconds) => waits.push(milliseconds),
    pollIntervalMs: 100,
  });

  assert.deepEqual(counts, { CRITICAL: 0, HIGH: 0 });
  assert.deepEqual(waits, [100]);
});

test("retries missing scan results, then waits for an in-progress scan to complete", async () => {
  const responses = [
    () => {
      throw createEcrScanReadError(
        "An error occurred (ScanNotFoundException) when calling the DescribeImageScanFindings operation: scan not ready",
      );
    },
    () => ({ imageScanStatus: { status: "IN_PROGRESS" } }),
    () => ({
      imageScanStatus: { status: "COMPLETE" },
      imageScanFindings: { findingSeverityCounts: { MEDIUM: 1 } },
    }),
  ];
  const waits = [];
  const counts = await waitForCleanImageScan({
    imageTag,
    getImageScan: async () => responses.shift()(),
    sleep: async (milliseconds) => waits.push(milliseconds),
    pollIntervalMs: 100,
  });

  assert.deepEqual(counts, { CRITICAL: 0, HIGH: 0 });
  assert.deepEqual(waits, [100, 100]);
});

test("blocks deployment when a completed scan has Critical or High findings", async () => {
  for (const findingSeverityCounts of [
    { CRITICAL: 1 },
    { HIGH: 2 },
  ]) {
    await assert.rejects(
      waitForCleanImageScan({
        imageTag,
        getImageScan: async () => ({
          imageScanStatus: { status: "COMPLETE" },
          imageScanFindings: { findingSeverityCounts },
        }),
      }),
      /ECR scan blocked image/,
    );
  }
});

test("fails closed when completed scan findings omit severity counts", async () => {
  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => ({
        imageScanStatus: { status: "COMPLETE" },
        imageScanFindings: {},
      }),
    }),
    /invalid finding severity counts/,
  );
});

test("fails closed when the ECR scan reports a terminal error status", async () => {
  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => ({ imageScanStatus: { status: "FAILED" } }),
    }),
    /ended with status FAILED/,
  );
});

test("fails immediately on non-retriable ECR scan errors", async () => {
  const scanError = new Error("ECR scan request was denied.");
  scanError.code = "AccessDeniedException";
  let attempts = 0;

  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => {
        attempts += 1;
        throw scanError;
      },
    }),
    (error) => error === scanError,
  );
  assert.equal(attempts, 1);
});

test("fails when an in-progress scan exceeds its deadline", async () => {
  let currentTime = 0;
  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => ({ imageScanStatus: { status: "IN_PROGRESS" } }),
      timeoutMs: 100,
      pollIntervalMs: 60,
      now: () => currentTime,
      sleep: async (milliseconds) => {
        currentTime += milliseconds;
      },
    }),
    /Timed out waiting for ECR scan completion/,
  );
});

test("fails closed when scan results remain missing until the deadline", async () => {
  let currentTime = 0;
  let attempts = 0;
  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => {
        attempts += 1;
        throw createEcrScanReadError(
          "An error occurred (ScanNotFoundException) when calling the DescribeImageScanFindings operation: scan not ready",
        );
      },
      timeoutMs: 100,
      pollIntervalMs: 60,
      now: () => currentTime,
      sleep: async (milliseconds) => {
        currentTime += milliseconds;
      },
    }),
    /Timed out waiting for ECR scan completion/,
  );
  assert.equal(attempts, 2);
});

test("rejects malformed ECR finding counts", async () => {
  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => ({
        imageScanStatus: { status: "COMPLETE" },
        imageScanFindings: { findingSeverityCounts: { HIGH: -1 } },
      }),
    }),
    /invalid HIGH finding count/,
  );
});
