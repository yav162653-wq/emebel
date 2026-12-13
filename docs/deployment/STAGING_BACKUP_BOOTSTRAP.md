# Staging backup OIDC bootstrap

## Status and scope

This runbook describes the manual, administrator-approved bootstrap. Before
running it, verify the live stack, role, OIDC provider, and GitHub variable;
never infer their existence from this template or its outputs.

An authorized staging AWS administrator runs this one-time bootstrap after
review and approval. It creates `emebel-github-infra-provisioner` and creates a
GitHub OIDC provider only if an existing provider ARN is not supplied. It does
not create the backup bucket: `emebel-staging-backups` remains owned by the
separate `emebel-staging-backup-infra` stack. The bucket ARN output is a fixed
intended ARN, not evidence that the bucket exists.

If the bootstrap stack was created from the earlier template, the live role
retains its previous IAM policy until an approved CloudFormation update is
applied and verified. Do not assume the live role has the narrower permissions
below based on this source template alone.

The provisioner policy uses explicit CloudFormation and S3 actions, scoped to
the named stack and bucket. It cannot manage IAM roles or policies, and the
backup stack grants runtime access through the S3 bucket policy without
changing the existing runtime role. The provisioner grants neither
`s3:DeleteBucket` nor `s3:PutObject`. The only resource ARN wildcard is the
generated stack-ID suffix in the exact CloudFormation stack ARN; the Guard rule
allows only that pattern.

**Privilege warning:** `s3:PutBucketPolicy` can change access controls on the
staging bucket. Keep the GitHub `staging-infrastructure` environment restricted
to reviewed branches and authorized reviewers. The explicit
`s3:PutBucketPublicAccessBlock` action can change the bucket's public-access
controls; CloudFormation delete/update actions can alter or delete the named
backup infrastructure stack.

## Security review: explicit actions

Service-wide wildcards (`cloudformation:*`, `s3:*`) are not allowed: a future
service API action could otherwise become available without a policy review.
The provisioner instead lists only the CloudFormation stack operations and S3
bucket-configuration operations required for the approved infrastructure
workflow. No IAM actions are granted because the backup stack contains no IAM
resources. `s3:CreateBucket` is included because the separate infrastructure
stack creates `emebel-staging-backups`; it is scoped to that exact bucket ARN.
`s3:GetBucketOwnershipControls` and `s3:PutBucketOwnershipControls` are also
required because that stack configures Bucket owner enforced (ACLs disabled).
Object upload and bucket deletion remain excluded.

CloudFormation stack ARNs contain an AWS-generated stack ID after the stack
name. The policy therefore uses the exact staging stack name followed by `/*`
to cover that generated ID; it does not grant CloudFormation access to other
stacks. This is the single approved resource-pattern wildcard, and
`infrastructure/aws/provisioner-scope.guard` asserts that it remains exact.

## Prerequisites

1. Use an administrator identity approved to create IAM OIDC providers, roles,
   and CloudFormation stacks in AWS account `203376972075`, region
   `ap-southeast-2`. Do not use production credentials or bypass an SCP.
2. Verify the AWS identity and region before creating anything:

   ```bash
   aws sts get-caller-identity
   ```

   Confirm the account is `203376972075`. If it is not, stop.
3. In repository `yav162653-wq/emebel`, create/protect the GitHub environment
   `staging-infrastructure`. Restrict deployment branches to `main` and require
   an authorized reviewer before allowing jobs to use the environment.
4. Review the template and its trust/policy statements. Do not use this
   bootstrap to create or alter production resources.
5. Run commands from the repository root. If
   `emebel-staging-backup-bootstrap` already exists, stop and inspect its
   ownership and state; do not overwrite or adopt it.

## Check the account OIDC provider

List existing providers:

```bash
aws iam list-open-id-connect-providers --region ap-southeast-2
```

If `arn:aws:iam::203376972075:oidc-provider/token.actions.githubusercontent.com`
is present, verify it with:

```bash
aws iam get-open-id-connect-provider \
  --open-id-connect-provider-arn \
    arn:aws:iam::203376972075:oidc-provider/token.actions.githubusercontent.com \
  --region ap-southeast-2
```

Confirm the provider URL is `token.actions.githubusercontent.com` and the
client ID list includes `sts.amazonaws.com`. Pass its exact ARN to the stack
using `ExistingGitHubOidcProviderArn`. The template then references it without
changing or managing it.

If no matching provider exists, leave `ExistingGitHubOidcProviderArn` at its
empty default. The stack creates the provider and retains it if the stack is
later deleted. Do not attempt to create a duplicate provider.

## Create and verify the bootstrap stack

For an existing, verified provider:

```bash
aws cloudformation create-stack \
  --stack-name emebel-staging-backup-bootstrap \
  --template-body file://infrastructure/aws/staging-backup-bootstrap.yml \
  --parameters \
    ParameterKey=ExistingGitHubOidcProviderArn,ParameterValue=arn:aws:iam::203376972075:oidc-provider/token.actions.githubusercontent.com \
  --capabilities CAPABILITY_NAMED_IAM \
  --region ap-southeast-2
```

If no provider exists, run the same command without `--parameters`:

```bash
aws cloudformation create-stack \
  --stack-name emebel-staging-backup-bootstrap \
  --template-body file://infrastructure/aws/staging-backup-bootstrap.yml \
  --capabilities CAPABILITY_NAMED_IAM \
  --region ap-southeast-2
```

Wait for completion and inspect the outputs:

```bash
aws cloudformation wait stack-create-complete \
  --stack-name emebel-staging-backup-bootstrap \
  --region ap-southeast-2

aws cloudformation describe-stacks \
  --stack-name emebel-staging-backup-bootstrap \
  --region ap-southeast-2 \
  --query 'Stacks[0].[StackStatus,Outputs]' \
  --output json
```

Verify the role trust and inline policy:

```bash
aws iam get-role \
  --role-name emebel-github-infra-provisioner \
  --query 'Role.[Arn,AssumeRolePolicyDocument]' \
  --output json

aws iam get-role-policy \
  --role-name emebel-github-infra-provisioner \
  --policy-name emebel-staging-infra-provisioner \
  --output json
```

Confirm the trust has both exact conditions:

- `aud`: `sts.amazonaws.com`
- `sub`: `repo:yav162653-wq@295563116/emebel@1464774997:environment:staging-infrastructure`

Confirm the inline policy contains only the two resource-scoped permission
sets described in the bootstrap template, and that it includes no IAM actions,
`s3:DeleteBucket`, or `s3:PutObject`. If the stack fails, stop and inspect
CloudFormation events; do not broaden permissions as a quick fix.

Because the OIDC provider is retained, a failed stack creation may leave the
new provider in IAM. Before retrying, re-list providers and, if the matching
provider now exists, pass its exact ARN as `ExistingGitHubOidcProviderArn`.

## GitHub configuration and workflow dependency

After review, configure the repository **variable**
`STAGING_INFRA_ROLE_ARN` to the `GitHubInfraProvisionerRoleArn` stack output.
Capture the role ARN, stack status/outputs, provider ARN/ownership, trust policy,
and inline policy in the approved change record. Do not capture OIDC tokens or
credentials.

The workflow
`.github/workflows/provision-staging-backup-infra.yml` expects the
`STAGING_INFRA_ROLE_ARN` repository variable to contain the verified
`GitHubInfraProvisionerRoleArn` output. It assumes
`emebel-github-infra-provisioner` directly; the bootstrap does not create a
separate CloudFormation execution role. Do not infer workflow readiness from
successful bootstrap outputs alone: verify the role trust and policy, set the
repository variable, and confirm the protected `staging-infrastructure`
environment before dispatching it with `apply: true`.

The backup bucket must also be created or verified through its separate
approved infrastructure workflow before any backup upload can run.

## Rollback

Only the authorized staging administrator should remove this bootstrap stack.
First verify the stack identity and check whether any other role uses the OIDC
provider. Then run:

```bash
aws cloudformation delete-stack \
  --stack-name emebel-staging-backup-bootstrap \
  --region ap-southeast-2

aws cloudformation wait stack-delete-complete \
  --stack-name emebel-staging-backup-bootstrap \
  --region ap-southeast-2
```

The provisioner role is removed with the stack. A provider created by this
stack has `DeletionPolicy: Retain`; it remains in IAM and requires a separate
reviewed cleanup only after confirming that no roles depend on it. A provider
passed in as an existing ARN is not managed by this stack. The backup bucket is
in a different stack and is not changed by this rollback; its own
`DeletionPolicy: Retain` protects its data if that stack is deleted.

Expected time is typically a few minutes for stack creation or deletion,
depending on AWS service response. The responsible person is the authorized
staging AWS administrator/change owner. Do not delete the backup infrastructure
stack as part of bootstrap rollback.
