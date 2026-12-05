import { execFileSync } from "node:child_process";
import { access, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { writeJobMetrics } from "./prometheus-job-metrics.mjs";

function requiredSetting(environment, name) {
  const value = environment[name]?.trim();
  if (!value) throw new Error(`${name} is required for PostgreSQL backup`);
  return value;
}

function validateRcloneDestination(destination) {
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]*:[^\s]+$/.test(destination)
    || /^local:/i.test(destination)
  ) {
    throw new Error("BACKUP_RCLONE_DESTINATION must name a configured off-site rclone remote");
  }
}

function defaultCommandRunner(executable, args, environment) {
  try {
    execFileSync(executable, args, {
      env: environment,
      stdio: "ignore",
      windowsHide: true,
    });
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error
      ? error.status
      : undefined;
    const commandName = basename(executable);
    throw new Error(
      `${commandName} failed${typeof status === "number" ? ` with exit code ${status}` : ""}`,
      { cause: error },
    );
  }
}

function checksum(content) {
  return createHash("sha256").update(content).digest("hex");
}

function makeArtifactName(now) {
  const timestamp = now.toISOString().replace(/[-:.]/g, "");
  return `emebel-postgres-${timestamp}`;
}

export async function runPostgresBackup({
  environment = process.env,
  commandRunner = defaultCommandRunner,
  temporaryDirectory = tmpdir(),
  now = new Date(),
} = {}) {
  const startedAt = Date.now();
  const metricsPath = requiredSetting(environment, "BACKUP_METRICS_FILE");
  let temporaryPath;
  let success = false;

  try {
    const host = requiredSetting(environment, "PGHOST");
    const database = requiredSetting(environment, "PGDATABASE");
    const user = requiredSetting(environment, "PGUSER");
    const passfile = requiredSetting(environment, "PGPASSFILE");
    const ageRecipient = requiredSetting(environment, "BACKUP_AGE_RECIPIENT");
    const destination = requiredSetting(environment, "BACKUP_RCLONE_DESTINATION");
    const port = environment.PGPORT?.trim() || "5432";

    if (user !== "emebel_backup") {
      throw new Error("PGUSER must use the dedicated emebel_backup role");
    }
    if (environment.PGPASSWORD) {
      throw new Error("Use PGPASSFILE instead of PGPASSWORD");
    }
    if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      throw new Error("PGPORT must be a valid TCP port");
    }
    validateRcloneDestination(destination);

    await access(passfile);
    if (process.platform !== "win32") {
      const passfileMode = (await stat(passfile)).mode & 0o777;
      if ((passfileMode & 0o077) !== 0) {
        throw new Error("PGPASSFILE permissions must be restricted to its owner");
      }
    }

    temporaryPath = await mkdtemp(join(temporaryDirectory, "emebel-postgres-backup-"));
    const artifactName = makeArtifactName(now);
    const archivePath = join(temporaryPath, `${artifactName}.dump`);
    const encryptedPath = `${archivePath}.age`;
    const checksumPath = `${archivePath}.sha256`;
    const remoteArchive = `${destination.replace(/\/+$/, "")}/${artifactName}.dump.age`;
    const remoteChecksum = `${destination.replace(/\/+$/, "")}/${artifactName}.dump.sha256`;
    const commandEnvironment = { ...environment };

    await commandRunner("pg_dump", [
      "--no-password",
      "--format=custom",
      "--no-owner",
      "--no-acl",
      "--file",
      archivePath,
      "--host",
      host,
      "--port",
      port,
      "--username",
      user,
      "--dbname",
      database,
    ], commandEnvironment);
    await commandRunner("pg_restore", ["--list", archivePath], commandEnvironment);

    const archiveHash = checksum(await readFile(archivePath));
    await writeFile(checksumPath, `${archiveHash}  ${basename(archivePath)}\n`, { mode: 0o600 });
    await commandRunner("age", ["-r", ageRecipient, "-o", encryptedPath, archivePath], commandEnvironment);

    await commandRunner("rclone", ["copyto", encryptedPath, remoteArchive], commandEnvironment);
    await commandRunner("rclone", ["copyto", checksumPath, remoteChecksum], commandEnvironment);
    await commandRunner("rclone", ["check", encryptedPath, remoteArchive, "--download"], commandEnvironment);
    await commandRunner("rclone", ["check", checksumPath, remoteChecksum, "--download"], commandEnvironment);

    success = true;
    return {
      artifact: `${artifactName}.dump.age`,
      sha256: archiveHash,
    };
  } finally {
    if (temporaryPath) await rm(temporaryPath, { recursive: true, force: true });
    await writeJobMetrics(metricsPath, "backup", {
      success,
      startedAt,
      finishedAt: Date.now(),
    });
  }
}

const scriptPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (scriptPath === fileURLToPath(import.meta.url)) {
  try {
    const result = await runPostgresBackup();
    console.log(JSON.stringify({ status: "uploaded_and_verified", ...result }));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "PostgreSQL backup failed");
    process.exitCode = 1;
  }
}
