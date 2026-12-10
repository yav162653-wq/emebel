# Staging deployment

The staging workflow builds immutable application and migration images in ECR,
then asks the staging EC2 instance to deploy them through Systems Manager.
Deployment completion requires a successful SSM response, a live revision
matching the tested commit, public smoke tests, and a second live revision
check. Any failure after preflight starts automatic application-image rollback.
The workflow never targets production.

## What the SSM investigation established

The affected EC2 instance was online with SSM Agent `3.3.4793.0`. A safe
nested-shell SSM command returned stdout and stderr, while the two historical
deploy commands reported `Success` and exit code zero with empty output. The
historical commands had no CloudWatch output configured, and the old command
logs were no longer available. Therefore the exact remote cause of those
specific empty responses could not be established.

The confirmed defect was that the old workflow treated SSM's status as adequate
evidence without durable command logging or an independent live-revision
check. This workflow enables SSM CloudWatch output and rejects empty stdout,
nonzero response codes, missing revision markers, and SHA mismatches.

## Bootstrap and GitHub configuration

Deployment is deliberately disabled unless the repository variable
`STAGING_DEPLOY_ENABLED` is exactly `true`. A normal successful CI run is
reported as gated off until then; a manual dispatch while disabled fails
explicitly. Do not enable it until the following are complete:

1. Review `infrastructure/aws/staging-deploy-bootstrap.yml`. The template
   creates the dedicated `emebel-staging-runtime` EC2 role and an instance
   profile for it. The role has `AmazonSSMManagedInstanceCore`, scoped ECR pull
   access, and write access only to the staging deployment log group; it has no
   S3 permissions. The existing `emebel-backups-prod` role is not modified.
2. Apply the bootstrap stack manually in the staging account and
   `ap-southeast-2`. Review the change set and account before applying it. The
   stack creates the immutable `emebel-staging` ECR repository, retained
   `/emebel/staging/deploy` log group, runtime role, and instance profile.
3. The live staging EC2 host must remain on its current instance profile until
   the runtime role and profile are created. The operator-only
   `script/deployment/switch-staging-instance-profile.sh` requires explicit
   staging confirmation, checks the current profile and target role, then
   replaces the association. It waits for SSM `Online`, verifies the runtime
   role identity and confirms the production backup bucket returns AccessDenied.
   A failed check automatically restores the captured previous profile and
   requires SSM `Online` again. Keep `STAGING_DEPLOY_ENABLED=false` until the
   role switch and remaining security checks are complete.
   Set `STAGING_RUNTIME_INSTANCE_PROFILE_NAME` to the
   `StagingRuntimeInstanceProfileName` output from the bootstrap stack; do not
   infer the profile name from the role name.
4. The staging template manages a registry-level `BASIC` scan-on-push rule
   filtered to `StagingEcrRepositoryName`; repositories outside this staging
   filter retain manual scanning. Both release images are built for `linux/amd64`
   with provenance and SBOM attestations disabled, then pushed using Docker v2
   media types. The scan gate verifies that each ECR image is a
   `application/vnd.docker.distribution.manifest.v2+json` single manifest before
   polling findings; OCI image indexes are rejected because ECR Basic scanning
   cannot scan them. The workflow polls scan results when ECR temporarily
   returns `ScanNotFoundException` or reports `IN_PROGRESS`, and fails closed if
   results do not arrive before the timeout, any other scan error occurs, or
   Critical/High findings are present. The scan gate is required before the
   deploy step and must not be bypassed. Basic ECR scanning covers supported OS
   package vulnerabilities; it does not replace application dependency or
   source-code scanning.
5. Deploy the separately reviewed `infrastructure/aws/staging-cloudtrail-audit.yml`
   stack from the staging account's `ap-southeast-2` CloudTrail home Region.
   Confirm the multi-Region trail, log-file validation, SSE-KMS delivery, and
   365-day S3 lifecycle retention before proceeding. See
   `docs/deployment/STAGING_CLOUDTRAIL.md`.
6. Confirm the GitHub OIDC role can still send and inspect SSM commands and now
   has the scoped ECR push policy. Confirm the staging runtime role has no
   production backup bucket access.
7. Configure these repository **variables**:

   | Variable | Required value |
   | --- | --- |
   | `STAGING_DEPLOY_ENABLED` | `false` until all security checks and smoke credentials are ready; then `true` |
   | `STAGING_AWS_ACCOUNT_ID` | `203376972075` |
   | `STAGING_AWS_REGION` | `ap-southeast-2` |
   | `STAGING_EC2_INSTANCE_ID` | `i-032f85b01a837622e` |
   | `STAGING_ECR_REPOSITORY_URI` | Repository URI output by the bootstrap stack |
   | `STAGING_DEPLOY_LOG_GROUP` | `/emebel/staging/deploy` |
   | `STAGING_BASE_URL` | `https://staging.emebelpro.uz` |

8. Keep `AWS_ROLE_ARN` configured as a repository **secret** for the approved
   staging OIDC role. Add `STAGING_SMOKE_USERNAME` and
   `STAGING_SMOKE_PASSWORD` as secrets for a dedicated local staging account.
   Do not use a production credential or put credentials in workflow variables,
   logs, source control, or chat.
9. Only after the bootstrap and all checks above are complete, set
   `STAGING_DEPLOY_ENABLED=true`.

The workflow pins the staging account, role, region, instance, repository,
log-group name, and HTTPS staging URL. A variable mistake cannot redirect the
workflow to a production target.

## Release, verification, and rollback

- CI completion on `main` selects the exact tested commit; manual dispatch is
  allowed only from `main`.
- GitHub Actions builds runtime and migration targets and pushes
  `sha-<commit>-<run>-<attempt>` and
  `migrate-<commit>-<run>-<attempt>` immutable tags as single-platform Docker
  v2 manifests without provenance or SBOM attestations. Both images carry the
  commit revision label. Unique run tags allow safe retries without attempting
  to overwrite immutable ECR tags.
- The Docker build uses a digest-pinned Node 22 Debian Bookworm slim base and
  upgrades installed OS packages. Migration grants use the existing Node `pg`
  dependency instead of adding a PostgreSQL CLI and its OS dependencies. CI
  also runs `npm audit --audit-level=high`.
- A manual `scan_only` dispatch from `main` builds, pushes, and ECR-scans both
  staging images without running SSM, migrations, smoke tests, or deployment.
  It does not enable `STAGING_DEPLOY_ENABLED`; use it to validate candidate
  images while deployment remains gated off.
- SSM preflight records the currently running SHA and Docker image ID.
- Before pulling images or applying migrations, the host rechecks that the live
  SHA/image ID still match preflight and pins that image as the local
  `emebel-staging-rollback:previous` tag. The tag is rotated to the current
  live image on the next deployment.
- The deploy and rollback scripts check the application and migration env files
  through non-interactive `sudo`, matching the root-owned Compose process. Keep
  those secret files root-restricted; do not broaden their permissions for the
  `ubuntu` deployment user.
- The host verifies its instance-profile account, pulls and validates both
  target images, applies migrations, recreates the app, and verifies the live
  SHA plus local health/readiness endpoints.
- GitHub Actions independently verifies the live SHA, then checks public
  health/readiness, product catalog, local login, authenticated session,
  logout, and session revocation. Login and logout obtain a session-bound CSRF
  token and send the same-origin `Origin` header required by the API.
- Any SSM, revision, or smoke failure triggers rollback to the captured local
  image ID. The rollback itself must return output, match the previous SHA, and
  pass health/readiness checks. If rollback cannot be verified, the workflow
  fails and opens a GitHub issue with a link to the run.
- The target source snapshot is retained on the host until rollback is no
  longer needed; deployment housekeeping keeps at most five snapshots.
- SSM output is streamed to the retained CloudWatch log group. The SSM helper
  reports the command ID and log group without echoing credentials.

Database migrations are **not** rolled back automatically. Continue to use
backward-compatible expand/contract migrations so the previously running app
can operate against the migrated schema after an app rollback. The local
rollback tag must not be pruned while a deployment is in progress.

ECS remains a separate future migration. This PR hardens the existing EC2 + SSM
staging path and does not create or modify production infrastructure.
