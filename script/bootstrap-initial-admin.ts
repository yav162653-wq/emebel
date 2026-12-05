import { runInitialAdminCli } from "../server/db/initial-admin-cli";

void runInitialAdminCli().then(
  (exitCode) => {
    process.exitCode = exitCode;
  },
  () => {
    process.stderr.write("Initial admin bootstrap failed unexpectedly.\n");
    process.exitCode = 1;
  },
);
