# Bootstrap Secret Production Preflight

Run this preflight on the actual production Linux Docker host after the runtime
images have been built or loaded, but before starting PostgreSQL, migrations,
bootstrap, or the application. It does not build or pull images and does not
start application or database services.

```sh
COMPOSE_ENV_FILE=.env.compose \
  ./script/preflight-bootstrap-secret.sh \
  --expected-owner-uid "${BOOTSTRAP_SECRET_OWNER_UID:?Set approved secret owner UID}" \
  --expected-owner-gid "${BOOTSTRAP_SECRET_OWNER_GID:?Set approved secret owner GID}" \
  --confirm-owner-policy \
  --confirm-log-review \
  --confirm-app-env-review
```

The script expects the Compose secret source to resolve to
`secrets/initial_admin_password` under the project root. It reads the resolved
Compose model internally but never prints the model or the contents of
`.env.compose`. The password file is never read for content, hashed, or printed.
The container probe uses filesystem access checks only.
Set the expected UID/GID from a deployment security policy approved before the
preflight; do not copy the values from the file's `stat` output as a substitute
for approval. Supply decimal IDs without leading zeroes. A missing policy
returns `NOT VERIFIED`, and a mismatch returns `FAIL`. The owner policy must be
approved independently, and all three operator attestations are required. Use
`--confirm-owner-policy` only after policy approval,
`--confirm-log-review` only after reviewing same-revision logging tests and code,
and `--confirm-app-env-review` only after securely reviewing the resolved app
environment and confirming the bootstrap password is not duplicated there.
No attestation permits printing environment values or Compose output.

## Automatic checks

The script fails closed with a non-zero exit code and reports `PASS`, `FAIL`, or
`NOT VERIFIED` for these checks:

1. Confirms it is running on Linux and requires `docker compose`, `jq`, `stat`,
   `realpath`, `getfacl`, `awk`, `grep`, `tail`, `dirname`, and `basename`.
2. Resolves the Compose model using the explicitly supplied `.env.compose` file;
   Compose output is captured and suppressed.
3. Requires the source to be the regular, canonical,
   non-symlink `secrets/initial_admin_password` file.
4. Requires an explicit expected file-owner UID/GID and matches both exactly.
   The file mode must be exactly `0400`, with no group/other or special mode
   bits, named ACL entries, or ACL mask.
5. Walks every parent directory from `secrets/` to `/`. It verifies each
   directory is owned by root or the approved file owner, grouped by root or the
   approved file group, has no group/other write or special mode bits, contains
   no named ACL entries or ACL mask, and has no default ACL entries. Symlinked
   or unverifiable path components fail closed. No permissions are changed.
6. Validates the resolved Compose model against explicit bootstrap and app
   service allowlists. The app allowlist rejects `env_file`, `configs`,
   `volumes_from`, `volumes`, `secrets`, `extends`, and any other unapproved
   service property; its environment keys and build settings are also
   allowlisted. The only top-level secret must be the expected file secret,
   attached only to bootstrap. The bootstrap service is restricted to the
   runtime image and expected environment keys.
7. Confirms `/secrets/` is excluded from the image build context, rejects
   Dockerignore negation patterns, and refuses an unreviewed
   `Dockerfile.dockerignore` override.
8. Runs a one-off bootstrap service container with `--no-deps --pull never`,
   overrides its entrypoint with a small Node access check, and confirms the
   actual non-root `node` UID/GID can read the mounted path. It does not invoke
   the bootstrap CLI or connect to the database; database and bootstrap identity
   environment values are blanked for this probe.
9. Runs the analogous one-off app service check. It confirms the bootstrap path
   and `INITIAL_ADMIN_*` environment keys are absent and no mount exists under
   `/run/secrets`; the resolved Compose allowlist rejects other app mount and
   config channels. The app database URL is blanked for the probe.
10. Rechecks the secret file identity after both probes and requires explicit
    owner-policy, log-review, and app-environment-review attestations before
    reporting `PASS`.

The probe containers use `--rm`; the script does not run `docker compose down`,
because that could stop or remove real deployment services. Compose may create
or reuse the project's network for the short-lived probes. If an image is
missing, the script does not build or pull it and reports `NOT VERIFIED`.

## Manual Linux host checks

The approved file UID/GID and parent-directory ownership policy must be
determined before running the preflight. If the script reports a failure or
`NOT VERIFIED`, stop; do not weaken the checks or continue deployment. For an
independent, content-free inspection, an operator may run:

```sh
stat -c '%F owner=%u group=%g mode=%a' secrets/initial_admin_password
namei -l secrets/initial_admin_password
getfacl -cp secrets/initial_admin_password
directory="$(dirname secrets/initial_admin_password)"
while :; do
  stat -c '%F owner=%u group=%g mode=%a' "$directory"
  getfacl -cp "$directory"
  [ "$directory" = / ] && break
  directory="$(dirname "$directory")"
done
```

These commands display path and permission metadata only, not the secret value.
The preflight is intentionally strict: symlinks, unapproved owners/groups,
group/other file access, named ACLs, default ACLs, writable parent directories,
or a different secret source path cause deployment to stop.

## Log and diagnostic review

The preflight itself prints only status, file metadata, and the actual container
UID/GID; its Node probes check filesystem access/existence without reading file
contents. It deliberately does not run the bootstrap CLI, so it cannot produce
evidence from a real bootstrap invocation before deployment. For the same
revision that will be deployed, require the bootstrap logging tests and code
review to confirm the CLI never logs the secret or raw errors containing it.
The app environment keys are restricted by the Compose allowlist, but the
preflight cannot detect the password copied into an otherwise allowed
environment value without reading the password. The operator must therefore
review the app environment through a secure method and attest with
`--confirm-app-env-review`.
Do not use shell tracing, `env`/`printenv`, unfiltered Compose output, or
diagnostics that dump process environments. If log safety cannot be established
or either operator review is incomplete, treat the gate as `NOT VERIFIED` and
stop.

## Isolated test fixture

Run the preflight control-flow tests on Linux or WSL from a Linux filesystem:

```sh
bash script/test-preflight-bootstrap-secret.sh
```

The test creates a temporary project and fake secret. It exercises the real
shell script using stubbed Docker/Compose, `jq`, and ACL commands, then invokes
the installed Compose client only against that temporary fixture to validate
its resolved model shape. It does not read `.env`, a real `.env.compose`, a real
secret, a project Compose file, or any database. It changes permissions only on
its temporary fixture and removes that exact fixture when finished. These tests
do not verify production Docker, filesystem ACLs, UID mappings, or deployment
images.

## Compose file-secret permission behavior

The current Compose configuration uses a `file` secret source. Docker Compose
documents that file-backed secrets are delivered using a bind mount and that
`uid`, `gid`, and `mode` overrides are silently ignored for this source; those
attributes are implemented only for `environment`-sourced secrets. This
project does not use environment-sourced secrets and does not rely on
`uid`/`gid`/`mode` overrides. The host ACL checks plus the runtime read probe
are the checks that matter.

See the official Docker documentation:

- [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/)
- [Compose service secrets and `uid`/`gid`/`mode`](https://docs.docker.com/reference/compose-file/container-spec/#secrets)

The local Windows environment previously reported Docker Compose
`v2.34.0-desktop.1`. That version/configuration is not evidence about the
production Linux host's Docker Engine, Compose plugin, filesystem, ACL, or user
namespace mappings. Windows `icacls`, Docker Desktop, and WSL2 permission
translation are not substitutes for Linux `getfacl` and the actual production
container probe. This script refuses to treat a non-Linux run as verified.

## Production deploy gate

Production deployment may proceed only when every required condition is
confirmed:

- The secret is at the expected path and protected by the approved host ACL.
- The expected file UID/GID policy was approved and explicitly attested.
- The secret file owner/group match the explicitly approved UID/GID policy;
  every parent directory passes the documented ownership, mode, ACL, and
  default-ACL policy.
- The actual bootstrap container user can read the mounted secret.
- The resolved app service passes its allowlist and the app container cannot
  see the secret path, bootstrap environment keys, or `/run/secrets` mounts.
- The secret value is not exposed by logs or diagnostics.
- The operator has completed and attested owner-policy, log, and app-environment
  reviews without printing secret values or environment dumps.

Any `FAIL` or `NOT VERIFIED` result means **stop deployment**. Do not start the
bootstrap job or application until the cause is resolved and the full preflight
returns `RESULT: PASS`.
