# Staging read-only check

## Status and scope

The `emebel-staging-readonly-role` stack is deployed with status
`CREATE_COMPLETE`; the read-only role, SSM document, log group, and runtime
log-delivery policy are present. The provisioning workflow succeeded in run
[49133932047](https://github.com/yav162653-wq/emebel/actions/runs/49133932047).
The existing `emebel-github-actions` role is unchanged.

The read-only workflow has been dispatched. Run
[49134708672](https://github.com/yav162653-wq/emebel/actions/runs/49134708672)
failed because the host-side check could not resolve `host.docker.internal` and
the staging backup bucket was absent. The SSM document was then updated to
version 2, which maps that container host-gateway alias to `127.0.0.1` for the
host-side database check only; the app's `DATABASE_URL` is unchanged.

The follow-up `check=all` run
[49138400639](https://github.com/yav162653-wq/emebel/actions/runs/49138400639)
connected to `emebel_staging`, but its schema-only dump failed with
`permission denied for table _prisma_migrations`. The S3 check failed with
`NoSuchBucket` for `emebel-staging-backups`. The check document is updated to
version 3: its database check now runs `SELECT 1` only and does not read or dump
application tables. The
SSM document version 3 is live: its database check runs `SELECT 1` only and
does not read or dump application tables. The `emebel-staging-backup-infra`
stack and bucket are not deployed, and the backup provisioning workflow is not
available on the GitHub default branch.

The workflow is manually dispatched from `main` and assumes
`emebel-github-readonly` through the `staging-readonly` GitHub environment. Its
SSM permission is limited to the fixed `emebel-staging-readonly-check` document
and staging instance `i-032f85b01a837622e`. It cannot invoke
`AWS-RunShellScript` or pass arbitrary commands.

## Check types

The SSM document accepts only these values:

- `host_prereqs`: reports paths and versions for `pg_dump`, `pg_restore`,
  `psql`, AWS CLI, Docker, and `jq`; requires PostgreSQL tools version 12 or
  later and matching `pg_dump`/`pg_restore` versions.
- `db_connectivity`: locates the staging app container, reads only the needed
  database connection fields without printing the URL or password, refuses
  databases other than `emebel_staging`, maps `host.docker.internal` to
  `127.0.0.1` for host-side commands only, and runs `SELECT 1` without reading
  application tables.
- `s3_access`: verifies the staging runtime role and makes a single-page
  `ListObjectsV2` request limited to the `postgres/` prefix. It reports only
  the returned item count on success (not object keys) and includes the AWS CLI
  error text on failure.
- `all`: runs those checks in sequence.

The checks do not deploy, migrate, seed, create a backup, or change host or
database state. SSM sends command output to the dedicated
`/emebel/staging/readonly-check` CloudWatch log group with seven-day retention.
The workflow reads streams only from this group and prints their output.

## IAM boundaries

The new GitHub role trusts only
`repo:yav162653-wq@295563116/emebel@1464774997:environment:staging-readonly`,
matching the repository's immutable OIDC subject prefix.
`ssm:SendCommand` is limited to the fixed document and staging instance. The role has no
`ssm:GetCommandInvocation` permission; AWS does not provide resource-level
scoping for that action, so command output is retrieved from the staging-only
CloudWatch log group instead.

The existing staging EC2 runtime role receives permission to send SSM output
to the dedicated log group. AWS requires `logs:DescribeLogGroups` with
`Resource: "*"`, which exposes log-group metadata only; log writes and the
GitHub role's log reads remain scoped to the dedicated staging check group.
The GitHub role cannot read other log groups.

## Deployment prerequisites

The deployment workflow is
`.github/workflows/provision-staging-readonly-role.yml`. It is
`workflow_dispatch`-only, requires `apply: true`, requires `main`, and targets
only `emebel-staging-readonly-role`. It assumes the OIDC role ARN from the
`STAGING_READONLY_PROVISIONER_ROLE_ARN` GitHub variable. Set that variable to
the ARN of the dedicated `emebel-github-readonly-provisioner` role after its
one-time administrator-approved bootstrap:

```text
arn:aws:iam::203376972075:role/emebel-github-readonly-provisioner
```

The workflow verifies this exact ARN and the assumed AWS identity before
deploying. The deployment passes `CAPABILITY_NAMED_IAM`, uses the existing
GitHub OIDC provider, and attaches the log-delivery policy only to
`emebel-staging-runtime` through the template.

Follow [`STAGING_READONLY_PROVISIONER.md`](./STAGING_READONLY_PROVISIONER.md)
to create and verify the dedicated provisioner role. The backup provisioner
and `emebel-github-actions` are not used or modified. Keep the
`staging-infrastructure` GitHub environment protected with required reviewers
and `main` as its allowed deployment branch. Do not deploy this template or
run the check workflow against production.
