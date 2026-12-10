import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const grantsFile = fileURLToPath(new URL("../../prisma/role-grants/runtime-grants.sql", import.meta.url));

export async function applyRuntimeRoleGrants(environment = process.env) {
  const connectionString = environment.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error("MIGRATION_DATABASE_URL is required to apply runtime role grants.");

  const grantsSql = await readFile(grantsFile, "utf8");
  const pool = new Pool({ connectionString });
  try {
    await pool.query(grantsSql);
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  applyRuntimeRoleGrants().catch((error) => {
    console.error("Applying runtime role grants failed", error);
    process.exitCode = 1;
  });
}
