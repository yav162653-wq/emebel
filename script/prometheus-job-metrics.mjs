import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

const jobMetricNames = {
  backup: "emebel_backup",
  restore_drill: "emebel_restore_drill",
};

async function readLastSuccess(metricsPath, metricName) {
  try {
    const contents = await readFile(metricsPath, "utf8");
    const match = contents.match(new RegExp(`^${metricName}_last_success_timestamp_seconds ([0-9.]+)$`, "m"));
    return match ? Number(match[1]) : undefined;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export async function writeJobMetrics(metricsPath, job, { success, startedAt, finishedAt }) {
  const metricPrefix = jobMetricNames[job];
  if (!metricPrefix) throw new Error("Unsupported monitored job");

  const lastSuccess = success
    ? finishedAt / 1000
    : await readLastSuccess(metricsPath, metricPrefix);
  const lines = [
    `# HELP ${metricPrefix}_last_attempt_timestamp_seconds Unix timestamp of the last attempt.`,
    `# TYPE ${metricPrefix}_last_attempt_timestamp_seconds gauge`,
    `${metricPrefix}_last_attempt_timestamp_seconds ${finishedAt / 1000}`,
    `# HELP ${metricPrefix}_last_run_success Whether the last attempt succeeded.`,
    `# TYPE ${metricPrefix}_last_run_success gauge`,
    `${metricPrefix}_last_run_success ${success ? 1 : 0}`,
    `# HELP ${metricPrefix}_last_duration_seconds Duration of the last attempt.`,
    `# TYPE ${metricPrefix}_last_duration_seconds gauge`,
    `${metricPrefix}_last_duration_seconds ${(finishedAt - startedAt) / 1000}`,
  ];

  if (lastSuccess !== undefined) {
    lines.push(
      `# HELP ${metricPrefix}_last_success_timestamp_seconds Unix timestamp of the last successful run.`,
      `# TYPE ${metricPrefix}_last_success_timestamp_seconds gauge`,
      `${metricPrefix}_last_success_timestamp_seconds ${lastSuccess}`,
    );
  }

  const temporaryPath = join(
    dirname(metricsPath),
    `.${basename(metricsPath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  try {
    await writeFile(temporaryPath, `${lines.join("\n")}\n`, { mode: 0o600 });
    await rename(temporaryPath, metricsPath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
