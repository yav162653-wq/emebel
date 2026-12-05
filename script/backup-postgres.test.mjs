import assert from "node:assert/strict";
import { copyFile, mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { runPostgresBackup } from "./backup-postgres.mjs";
import { writeJobMetrics } from "./prometheus-job-metrics.mjs";

async function createFixture() {
  const root = await mkdtemp(join(tmpdir(), "emebel-backup-test-"));
  const work = join(root, "work");
  const remote = join(root, "remote");
  const metricsDirectory = join(root, "metrics");
  await Promise.all([
    mkdir(work),
    mkdir(remote),
    mkdir(metricsDirectory),
  ]);
  const passfile = join(root, "pgpass");
  const metricsFile = join(metricsDirectory, "backup.prom");
  await writeFile(passfile, "localhost:5432:emebel_test:emebel_backup:test-only\n", { mode: 0o600 });
  return {
    root,
    work,
    remote,
    metricsFile,
    environment: {
      PGHOST: "127.0.0.1",
      PGPORT: "5432",
      PGDATABASE: "emebel_test",
      PGUSER: "emebel_backup",
      PGPASSFILE: passfile,
      BACKUP_AGE_RECIPIENT: "age1testrecipient",
      BACKUP_RCLONE_DESTINATION: "offsite:customer-a/postgres",
      BACKUP_METRICS_FILE: metricsFile,
    },
  };
}

function createCommandRunner(remoteRoot, { failOn } = {}) {
  const commands = [];
  const run = (executable, args, environment) => {
    commands.push({ executable, args, environment });
    if (`${executable} ${args[0]}` === failOn) {
      throw new Error("simulated command failure");
    }

    if (executable === "pg_dump") {
      const archive = args[args.indexOf("--file") + 1];
      return writeFile(archive, Buffer.from("custom-format-archive"));
    }
    if (executable === "age") {
      const output = args[args.indexOf("-o") + 1];
      const input = args.at(-1);
      return writeFile(output, Buffer.from(`encrypted:${input}`));
    }
    if (executable === "rclone" && args[0] === "copyto") {
      const source = args[1];
      const destination = args[2].slice("offsite:".length);
      const target = join(remoteRoot, destination);
      return mkdir(join(target, ".."), { recursive: true })
        .then(() => copyFile(source, target));
    }
    if (executable === "rclone" && args[0] === "check") {
      const source = args[1];
      const destination = join(remoteRoot, args[2].slice("offsite:".length));
      return Promise.all([
        readFile(source),
        readFile(destination),
      ]).then(([local, uploaded]) => assert.deepEqual(uploaded, local));
    }
  };
  run.commands = commands;
  return run;
}

test("backup verifies, encrypts, uploads, checks off-site copies, and cleans temporary files", async (t) => {
  const fixture = await createFixture();
  t.after(() => rm(fixture.root, { recursive: true, force: true }));
  const commandRunner = createCommandRunner(fixture.remote);

  const result = await runPostgresBackup({
    environment: fixture.environment,
    commandRunner,
    temporaryDirectory: fixture.work,
    now: new Date("2026-12-05T00:00:00.000Z"),
  });

  assert.match(result.artifact, /^emebel-postgres-20261205T000000000Z\.dump\.age$/);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  assert.equal((await readdir(fixture.work)).length, 0);
  assert.ok(commandRunner.commands.some(({ executable, args }) =>
    executable === "pg_dump" && args.includes("--no-password") && args.includes("--format=custom")));
  assert.ok(commandRunner.commands.some(({ executable, args }) =>
    executable === "rclone" && args[0] === "check" && args.includes("--download")));
  assert.ok(commandRunner.commands.every(({ args }) =>
    !args.join(" ").includes("test-only")));

  const metrics = await readFile(fixture.metricsFile, "utf8");
  assert.match(metrics, /emebel_backup_last_run_success 1/);
  assert.match(metrics, /emebel_backup_last_success_timestamp_seconds/);
});

test("backup failures are surfaced and temporary artifacts are removed", async (t) => {
  const fixture = await createFixture();
  t.after(() => rm(fixture.root, { recursive: true, force: true }));

  await assert.rejects(
    runPostgresBackup({
      environment: fixture.environment,
      commandRunner: createCommandRunner(fixture.remote, { failOn: "rclone copyto" }),
      temporaryDirectory: fixture.work,
    }),
    /simulated command failure/,
  );

  assert.equal((await readdir(fixture.work)).length, 0);
  const metrics = await readFile(fixture.metricsFile, "utf8");
  assert.match(metrics, /emebel_backup_last_run_success 0/);
  assert.doesNotMatch(metrics, /emebel_backup_last_success_timestamp_seconds/);
});

test("backup refuses app/migration roles and local upload destinations", async (t) => {
  const fixture = await createFixture();
  t.after(() => rm(fixture.root, { recursive: true, force: true }));

  await assert.rejects(
    runPostgresBackup({
      environment: { ...fixture.environment, PGUSER: "emebel_app" },
      commandRunner: createCommandRunner(fixture.remote),
      temporaryDirectory: fixture.work,
    }),
    /dedicated emebel_backup role/,
  );
  await assert.rejects(
    runPostgresBackup({
      environment: {
        ...fixture.environment,
        BACKUP_RCLONE_DESTINATION: "local:backups",
      },
      commandRunner: createCommandRunner(fixture.remote),
      temporaryDirectory: fixture.work,
    }),
    /off-site rclone remote/,
  );
});

test("restore drill metrics retain the last successful timestamp after a failure", async (t) => {
  const fixture = await createFixture();
  t.after(() => rm(fixture.root, { recursive: true, force: true }));

  await writeJobMetrics(fixture.metricsFile, "restore_drill", {
    success: true,
    startedAt: 1_000,
    finishedAt: 2_000,
  });
  await writeJobMetrics(fixture.metricsFile, "restore_drill", {
    success: false,
    startedAt: 3_000,
    finishedAt: 4_000,
  });

  const metrics = await readFile(fixture.metricsFile, "utf8");
  assert.match(metrics, /emebel_restore_drill_last_run_success 0/);
  assert.match(metrics, /emebel_restore_drill_last_success_timestamp_seconds 2/);
});
