import assert from "node:assert/strict";
import test from "node:test";
import { waitForCleanImageScan } from "./ecr-image-scan.mjs";

const imageTag = "sha-abcdef123456";

test("waits for scan completion and accepts images without Critical or High findings", async () => {
  const statuses = [
    { imageScanStatus: { status: "IN_PROGRESS" } },
    {
      imageScanStatus: { status: "COMPLETE" },
      findingSeverityCounts: { MEDIUM: 2, LOW: 1 },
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
          findingSeverityCounts,
        }),
      }),
      /ECR scan blocked image/,
    );
  }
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

test("fails when scan completion exceeds its deadline", async () => {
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

test("rejects malformed ECR finding counts", async () => {
  await assert.rejects(
    waitForCleanImageScan({
      imageTag,
      getImageScan: async () => ({
        imageScanStatus: { status: "COMPLETE" },
        findingSeverityCounts: { HIGH: -1 },
      }),
    }),
    /invalid HIGH finding count/,
  );
});
