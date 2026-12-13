# Staging backup infrastructure

## Status

The backup stack template and OIDC workflow are prepared but have **not** been
applied. The bucket remains absent. When deployed, the stack grants the staging
runtime role access through the bucket resource policy and does not attach or
change any IAM policy on an existing role. The workflow intentionally does
nothing unless `apply` is explicitly set to `true`.

## Resources

`infrastructure/aws/staging-backup-infra.yml` provisions the following in
`ap-southeast-2`:

- Bucket `emebel-staging-backups`, with SSE-S3, all four S3 Block Public Access
  settings enabled, and Bucket owner enforced (ACLs disabled).
- Lifecycle rules for `postgres/`: make completed backups eligible for
  expiration after 30 days and abort incomplete multipart uploads after one
  day. Versioning is disabled so timestamped backup objects do not retain
  noncurrent copies beyond the requested 30-day retention window. S3 lifecycle
  expiry is asynchronous; 30 days is the eligibility threshold, not a
  guaranteed deletion instant.
- A bucket policy requiring TLS, allowing object reads and writes only from
  `emebel-staging-runtime` on `postgres/`, denying other principals object
  access, allowing that role to list only `postgres/`, and denying the runtime
  role object access outside that prefix.

ACLs are disabled, so `s3:PutObjectAcl` is deliberately not granted. The
scoped `s3:GetObject` permission supports post-upload `HeadObject` verification
and restores from this staging backup prefix. The staging role can list only
the `postgres/` prefix; bucket-root listing, delete, ACL, and production-bucket
access are not granted. These grants are resource-based bucket-policy
permissions; this stack does not modify the existing runtime role's IAM
policies. Explicit denies from other applicable policies still take precedence.
For a read-only listing check that does not print object keys, run:

```sh
aws s3api list-objects-v2 \
  --bucket emebel-staging-backups \
  --prefix postgres/ \
  --max-keys 1 \
  --no-paginate \
  --query 'KeyCount' \
  --output text \
  --region ap-southeast-2
```
Bucket-owner-enforced mode is the S3 default for new buckets and ACL requests
other than bucket-owner-full-control fail; the backup upload should not send an
ACL header.

The intended bucket ARN is `arn:aws:s3:::emebel-staging-backups`; this ARN does
not prove that the bucket exists. If the name is already owned or the bucket is
not managed by this stack, CloudFormation deployment will fail closed rather
than adopting it.

## OIDC bootstrap and GitHub configuration

The one-time admin-reviewed OIDC and provisioner bootstrap is documented in
[`STAGING_BACKUP_BOOTSTRAP.md`](./STAGING_BACKUP_BOOTSTRAP.md). It creates
`emebel-github-infra-provisioner`, restricted to
`yav162653-wq/emebel`'s `staging-infrastructure` environment. The updated
bootstrap template scopes the provisioner to the stack and bucket only, with
no IAM policy-management actions. If the bootstrap stack was created from the
older template, apply and verify its reviewed update before dispatching the
backup workflow. The bootstrap does not deploy this bucket stack.

Configure `STAGING_INFRA_ROLE_ARN` only after the bootstrap output and trust
policy have been reviewed:

| Variable | Required value |
| --- | --- |
| `STAGING_INFRA_ROLE_ARN` | `GitHubInfraProvisionerRoleArn` output from the bootstrap stack |

The workflow
`.github/workflows/provision-staging-backup-infra.yml` uses the
`STAGING_INFRA_ROLE_ARN` variable and expects the
`emebel-github-infra-provisioner` role created by the bootstrap stack. It uses
that scoped role directly for CloudFormation operations; the bootstrap does
not create a separate CloudFormation execution role and cannot manage IAM
roles or policies. Do not substitute the read-only or application deployment
roles. The workflow cannot deploy until
the bootstrap stack has been reviewed and applied by an authorized staging
administrator, the variable is set to the verified role ARN, and the protected
GitHub environment is configured.

Pull-request CI validates the template with cfn-lint and cfn-guard. The
provisioning workflow does not call `cloudformation:ValidateTemplate` because
AWS does not support resource-level scope for that action; avoiding it keeps
the OIDC role restricted to the named stack and bucket. CloudFormation errors
during deployment are surfaced by the workflow.

## Observability and cost

This template does not enable S3 server access logging, CloudTrail object-level
data events, or CloudWatch request metrics. Enable those through the approved
staging audit stack after confirming its log destination and retention. They
improve auditability but add data-event, request-metric, and log-storage costs.
Storage and PUT-request costs depend on backup size and frequency; the 30-day
lifecycle limits retained object storage.
