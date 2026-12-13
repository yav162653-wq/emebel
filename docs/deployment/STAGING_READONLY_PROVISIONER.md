# Staging read-only stack provisioner

## Status and scope

`infrastructure/aws/staging-readonly-provisioner.yml` and the dedicated
workflow are maintained in the repository. The provisioner role has been
bootstrapped and `STAGING_READONLY_PROVISIONER_ROLE_ARN` is configured. The
first read-only stack deployment rolled back to `ROLLBACK_COMPLETE` because
the provisioner's log-group tagging permission did not match the ARN used by
CloudWatch Logs. Rollback removed the read-only role, SSM document, log group,
and runtime log-delivery policy; none of those resources is currently present.
The existing `emebel-github-actions` role remains unchanged.

This one-time bootstrap creates
`arn:aws:iam::203376972075:role/emebel-github-readonly-provisioner`. It trusts
only `repo:yav162653-wq@295563116/emebel@1464774997` through the protected
`staging-infrastructure` GitHub environment. The immutable owner/repository ID
prefix matches the repository's configured OIDC subject customization. Its
inline policy manages only
the `emebel-staging-readonly-role` stack, the `emebel-github-readonly` role,
the `emebel-staging-runtime` inline policy attachment, the fixed SSM document,
and the dedicated read-only-check log group. It has no backup-stack access or
production stack-management, log-event read, or mutation permissions. Its only
account-wide read is `logs:DescribeLogGroups`, which exposes log-group metadata
but not log events and cannot be resource-scoped by IAM.

**Privilege warning:** permission to create and attach inline policies to
`emebel-github-readonly` is security-sensitive. Keep the `staging-infrastructure`
environment restricted to `main` and require authorized reviewers. Review any
change to the read-only-role template and its policy before dispatching its
provisioning workflow.

## Prerequisites

1. An authorized staging AWS administrator must verify account
   `203376972075`, region `ap-southeast-2`, and the existing GitHub OIDC
   provider `arn:aws:iam::203376972075:oidc-provider/token.actions.githubusercontent.com`.
   Verify the provider URL and audience before using it:

   ```bash
   aws iam get-open-id-connect-provider \
     --open-id-connect-provider-arn \
       arn:aws:iam::203376972075:oidc-provider/token.actions.githubusercontent.com \
     --query '[Url,ClientIDList]' \
     --output json
   ```

   Confirm the URL is `token.actions.githubusercontent.com` and the client ID
   list contains `sts.amazonaws.com`.
2. The GitHub `staging-infrastructure` environment must allow deployments only
   from `main` and require an authorized reviewer.
3. Review the trust and permission documents below. Do not run these commands
   with production credentials or deploy to production.

## Create the trust document

Save as `trust.json`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "GitHubStagingInfrastructureEnvironment",
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::203376972075:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": "repo:yav162653-wq@295563116/emebel@1464774997:environment:staging-infrastructure"
        }
      }
    }
  ]
}
```

## Create the inline policy document

Save as `policy.json`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ManageOnlyStagingReadOnlyRoleStack",
      "Effect": "Allow",
      "Action": [
        "cloudformation:CreateStack",
        "cloudformation:UpdateStack",
        "cloudformation:DeleteStack",
        "cloudformation:DescribeStacks",
        "cloudformation:DescribeStackEvents",
        "cloudformation:DescribeStackResources",
        "cloudformation:GetTemplate",
        "cloudformation:CreateChangeSet",
        "cloudformation:DescribeChangeSet",
        "cloudformation:ExecuteChangeSet",
        "cloudformation:DeleteChangeSet",
        "cloudformation:ListStackResources",
        "cloudformation:GetTemplateSummary"
      ],
      "Resource": "arn:aws:cloudformation:ap-southeast-2:203376972075:stack/emebel-staging-readonly-role/*"
    },
    {
      "Sid": "ManageOnlyReadOnlyGitHubRole",
      "Effect": "Allow",
      "Action": [
        "iam:CreateRole",
        "iam:UpdateRole",
        "iam:UpdateAssumeRolePolicy",
        "iam:GetRole",
        "iam:DeleteRole",
        "iam:TagRole",
        "iam:UntagRole"
      ],
      "Resource": "arn:aws:iam::203376972075:role/emebel-github-readonly"
    },
    {
      "Sid": "ManageOnlyReadOnlyGitHubRoleInlinePolicy",
      "Effect": "Allow",
      "Action": [
        "iam:PutRolePolicy",
        "iam:GetRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:ListRolePolicies"
      ],
      "Resource": "arn:aws:iam::203376972075:role/emebel-github-readonly"
    },
    {
      "Sid": "ManageOnlyStagingRuntimeInlinePolicy",
      "Effect": "Allow",
      "Action": [
        "iam:PutRolePolicy",
        "iam:GetRolePolicy",
        "iam:DeleteRolePolicy",
        "iam:ListRolePolicies",
        "iam:GetRole"
      ],
      "Resource": "arn:aws:iam::203376972075:role/emebel-staging-runtime"
    },
    {
      "Sid": "ManageOnlyReadOnlyCheckDocument",
      "Effect": "Allow",
      "Action": [
        "ssm:CreateDocument",
        "ssm:DescribeDocument",
        "ssm:GetDocument",
        "ssm:ListTagsForResource",
        "ssm:UpdateDocument",
        "ssm:UpdateDocumentDefaultVersion",
        "ssm:DeleteDocument"
      ],
      "Resource": "arn:aws:ssm:ap-southeast-2:203376972075:document/emebel-staging-readonly-check"
    },
    {
      "Sid": "ManageOnlyReadOnlyCheckLogGroup",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:PutRetentionPolicy",
        "logs:DeleteLogGroup"
      ],
      "Resource": "arn:aws:logs:ap-southeast-2:203376972075:log-group:/emebel/staging/readonly-check"
    },
    {
      "Sid": "DescribeLogGroupsForStaging",
      "Effect": "Allow",
      "Action": "logs:DescribeLogGroups",
      "Resource": "*"
    },
    {
      "Sid": "TagOnlyReadOnlyCheckLogGroup",
      "Effect": "Allow",
      "Action": "logs:TagResource",
      "Resource": "arn:aws:logs:ap-southeast-2:203376972075:log-group:/emebel/staging/readonly-check:*"
    },
    {
      "Sid": "UntagOnlyReadOnlyCheckLogGroup",
      "Effect": "Allow",
      "Action": "logs:UntagResource",
      "Resource": "arn:aws:logs:ap-southeast-2:203376972075:log-group:/emebel/staging/readonly-check:*"
    }
  ]
}
```

The CloudFormation stack ARN includes an AWS-generated stack-ID suffix, so
`/*` is limited to that suffix on the one exact stack name. There are no
wildcard actions. The `logs:TagResource` and `logs:UntagResource` permissions
use the trailing `:*` form required for CloudWatch Logs log-group tagging;
they are limited to the dedicated check log group. `logs:DescribeLogGroups` is
the only permission with `Resource: "*"`: AWS does not define a resource type
for this list action, so it can expose log-group metadata account-wide but
cannot read log events or modify groups. The guard allows only this exact
action as a resource-wildcard exception. See the [CloudWatch Logs service
authorization reference](https://docs.aws.amazon.com/service-authorization/latest/reference/list_logs.html).
`ssm:UpdateDocumentDefaultVersion` is limited to the fixed read-only check
document so CloudFormation can select the document version it just published
and restore its prior default during rollback.
The role does not include `cloudformation:ValidateTemplate`; the deployment
workflow does not call that API.

## Create and verify the role

Run from the directory containing the reviewed `trust.json` and `policy.json`:

```bash
aws iam create-role \
  --role-name emebel-github-readonly-provisioner \
  --description "Dedicated OIDC role for the staging read-only check stack" \
  --max-session-duration 3600 \
  --assume-role-policy-document file://trust.json \
  --tags Key=Environment,Value=staging Key=Purpose,Value=read-only-stack-provisioner

aws iam put-role-policy \
  --role-name emebel-github-readonly-provisioner \
  --policy-name ManageReadOnlyRoleStack \
  --policy-document file://policy.json
```

Verify the role trust and inline policy:

```bash
aws iam get-role \
  --role-name emebel-github-readonly-provisioner \
  --query 'Role.[Arn,AssumeRolePolicyDocument]' \
  --output json

aws iam get-role-policy \
  --role-name emebel-github-readonly-provisioner \
  --policy-name ManageReadOnlyRoleStack \
  --output json
```

Confirm the trust subject is exactly
`repo:yav162653-wq@295563116/emebel@1464774997:environment:staging-infrastructure`,
the audience is `sts.amazonaws.com`, and every policy resource matches the
reviewed policy above. Stop if the role already exists; inspect its ownership
and configuration instead of overwriting it.

## Configure GitHub and deploy the read-only stack

After the administrator verifies the created role, set the repository variable
`STAGING_READONLY_PROVISIONER_ROLE_ARN` to:

```text
arn:aws:iam::203376972075:role/emebel-github-readonly-provisioner
```

The role's trust requires the
`.github/workflows/provision-staging-readonly-role.yml` job to use the
`staging-infrastructure` environment. From `main`, dispatch that workflow with
`apply: true` only after review and approval. It targets only
`emebel-staging-readonly-role`; do not use the backup provisioner or the
application deployment workflow.

## Evidence to retain

Record the administrator-approved change reference, verified AWS account and
region, role ARN, exact OIDC trust subject/audience, and the complete inline
policy document. Do not record credentials, tokens, or database connection
values. After a successful workflow run, retain the workflow run URL and
CloudFormation stack output showing the read-only provisioner role ARN,
read-only GitHub role ARN, SSM document name, and dedicated log-group name.
