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

1. Review `infrastructure/aws/staging-deploy-bootstrap.yml`, especially the
   existing EC2 instance role parameter. The live staging host currently uses
   the role `emebel-backups-prod`; the template adds only scoped ECR pull and
   SSM CloudWatch log-write permissions to that role, and scoped ECR push
   permissions to `emebel-github-actions`.
2. Apply the bootstrap stack manually in the staging account and
   `ap-southeast-2`. This repository change does not apply the stack. The stack
   creates the immutable `emebel-staging` ECR repository and retained
   `/emebel/staging/deploy` log group. Review the change set and account before
   applying it.
3. Confirm the GitHub OIDC role can still send and inspect SSM commands and now
   has the scoped ECR push policy. Confirm the EC2 role can pull that repository
   and write only to the staging deployment log group.
4. Configure these repository **variables**:

   | Variable | Required value |
   | --- | --- |
   | `STAGING_DEPLOY_ENABLED` | `false` until bootstrap and smoke credentials are ready; then `true` |
   | `STAGING_AWS_ACCOUNT_ID` | `203376972075` |
   | `STAGING_AWS_REGION` | `ap-southeast-2` |
   | `STAGING_EC2_INSTANCE_ID` | `i-032f85b01a837622e` |
   | `STAGING_ECR_REPOSITORY_URI` | Repository URI output by the bootstrap stack |
   | `STAGING_DEPLOY_LOG_GROUP` | `/emebel/staging/deploy` |
   | `STAGING_BASE_URL` | `https://staging.emebelpro.uz` |

5. Keep `AWS_ROLE_ARN` configured as a repository **secret** for the approved
   staging OIDC role. Add `STAGING_SMOKE_USERNAME` and
   `STAGING_SMOKE_PASSWORD` as secrets for a dedicated local staging account.
   Do not use a production credential or put credentials in workflow variables,
   logs, source control, or chat.
6. Only after the bootstrap and all checks above are complete, set
   `STAGING_DEPLOY_ENABLED=true`.

The workflow pins the staging account, role, region, instance, repository,
log-group name, and HTTPS staging URL. A variable mistake cannot redirect the
workflow to a production target.

## Release, verification, and rollback

- CI completion on `main` selects the exact tested commit; manual dispatch is
  allowed only from `main`.
- GitHub Actions builds runtime and migration targets and pushes
  `sha-<commit>-<run>-<attempt>` and
  `migrate-<commit>-<run>-<attempt>` immutable tags. Both images carry the
  commit revision label. Unique run tags allow safe retries without attempting
  to overwrite immutable ECR tags.
- SSM preflight records the currently running SHA and Docker image ID.
- The host verifies its instance-profile account, pulls and validates both
  target images, applies migrations, recreates the app, and verifies the live
  SHA plus local health/readiness endpoints.
- GitHub Actions independently verifies the live SHA, then checks public
  health/readiness, product catalog, local login, authenticated session,
  logout, and session revocation.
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
can operate against the migrated schema after an app rollback. The original
Docker image is kept locally for rollback and must not be pruned while a
deployment is in progress.

ECS remains a separate future migration. This PR hardens the existing EC2 + SSM
staging path and does not create or modify production infrastructure.
