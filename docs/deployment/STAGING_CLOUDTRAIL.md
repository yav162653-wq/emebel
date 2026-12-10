# Staging CloudTrail audit trail

This is a separate, operator-reviewed CloudFormation stack for durable audit
logging in the staging account. Deploy it only after PR approval, from the
staging account's `ap-southeast-2` CloudTrail home Region. The trail is
multi-Region and includes global service events; it records management
read/write events.
It does not enable S3 data events, which must be scoped to the sensitive
application buckets in a separately reviewed change.

The stack creates a dedicated S3 bucket with all S3 Block Public Access controls
enabled, bucket-owner-enforced ownership, versioning, TLS-only access, default
SSE-KMS encryption, and CloudTrail SSE-KMS encryption. A customer-managed KMS
key with automatic rotation encrypts the logs. The key and delivery policy
restrict CloudTrail access to this account and trail. The trail enables log-file
validation. The KMS policy includes CloudTrail's documented encrypt, decrypt
(required for the S3 Bucket Key setting), and key-description permissions.

Current CloudTrail objects expire after 365 days. Versioning is enabled for
recovery from accidental changes; expired noncurrent versions are removed by
the next one-day lifecycle interval, and expired delete markers are cleaned up.
As with all S3 lifecycle rules, expiry is asynchronous rather than an exact
wall-clock deletion deadline. The bucket, bucket policy, KMS key, and trail use
`DeletionPolicy: Retain` and `UpdateReplacePolicy: Retain` so stack teardown or
replacement does not silently orphan or delete audit records or interrupt an
already retained trail. Removing or rotating these retained resources requires
an explicit audit-data ownership and recovery plan.

## Review and validation before deployment

1. Review `infrastructure/aws/staging-cloudtrail-audit.yml` and confirm the
   CloudTrail home Region is `ap-southeast-2` and the `CloudTrailTrailName`
   parameter is unique in the account.
2. Confirm there is no existing trail with the same name and that this stack is
   deployed in the intended staging account. Keep
   `STAGING_DEPLOY_ENABLED=false`.
3. Use a reviewed CloudFormation change set. Inspect all resources and service
   validation events before executing it. Verify the IAM principal has
   least-privilege permissions to create the trail, KMS key, S3 bucket, and
   related policies.
4. After deployment, verify `IsLogging`, multi-Region and global-service-event
   settings, log-file validation, SSE-KMS key, bucket public-access block,
   versioning, lifecycle expiration, and a delivered log file.
5. Keep the staging deploy gate disabled until CloudTrail delivery is verified
   and the remaining staging security checks are complete.

The stack grants no named operator access to read archived logs. Grant only
approved auditors the required `s3:GetObject` and KMS decrypt permissions
through a separately reviewed IAM policy; do not broaden the bucket or key
policy to public or unspecified principals.

CloudTrail management-event delivery has one copy included at no additional
CloudTrail event-delivery charge under current pricing. S3 storage/requests and
AWS KMS requests still incur charges; enabling additional copies or data events
may add CloudTrail charges. Review [CloudTrail pricing](https://aws.amazon.com/cloudtrail/pricing/)
and [S3 pricing](https://aws.amazon.com/s3/pricing/) for current rates.

The delivery bucket policy follows the [CloudTrail S3 bucket policy guidance](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/create-s3-bucket-policy-for-cloudtrail.html);
the KMS key policy follows [CloudTrail KMS key policy requirements](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/create-kms-key-policy-for-cloudtrail.html).
After delivery begins, validate digest files using the [CloudTrail log-file integrity procedure](https://docs.aws.amazon.com/awscloudtrail/latest/userguide/cloudtrail-log-file-validation-intro.html).

For ongoing observability, consider separate S3 server-access logging,
CloudWatch metrics/alarms for trail delivery and bucket health, and narrowly
scoped CloudTrail data events for sensitive application buckets. Do not enable
data-event logging on this trail's own destination bucket without analyzing
recursive event volume and cost.
