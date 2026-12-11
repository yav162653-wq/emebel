# Product media storage

The admin product editor uploads image files directly to a private S3 bucket
using short-lived presigned POST policies. The API verifies each uploaded
object, copies it from `uploads/` to `products/`, and stores the ordered gallery
in PostgreSQL. CloudFront uses Origin Access Control for reads; a viewer
function denies every path outside `products/`. Product variants are not part
of this design.

When CloudFront is unavailable, `PRODUCT_MEDIA_DELIVERY_MODE=s3-presigned`
keeps the bucket private and serves managed images through a same-origin API
redirect to a short-lived S3 presigned GET URL. The API only signs finalized
`products/` image keys; upload intents remain unavailable for reads. Use the
application HTTPS origin as `PRODUCT_MEDIA_BASE_URL` in this mode. This is a
temporary delivery mode; use the default `cloudfront` mode after the
CloudFront distribution is available.

## Provisioning

The application change does not create AWS resources. Deploy
[`infrastructure/aws/product-media.yml`](../../infrastructure/aws/product-media.yml)
as a separate CloudFormation stack after choosing the environment:

- `EnvironmentName`: a lowercase environment label.
- `ProductMediaRuntimeRoleName`: the existing application EC2 runtime role.
- `AllowedOrigins`: the exact HTTPS browser origins that administer the
  catalog, comma-separated.

Record the stack outputs `ProductMediaBucketName`, `ProductMediaBaseUrl`, and
`ProductMediaLogBucketName`. Set `AWS_REGION` to the stack's region. The application
uses the default AWS SDK credential chain and the EC2 role; do not add static
AWS credentials to environment files. The stack grants the runtime role access
only to the `uploads/` and `products/` object prefixes.

The bucket blocks all public access, uses server-side encryption, versioning,
and requires TLS. CloudFront uses Origin Access Control and can read only
`products/`; its viewer function rejects all other paths. The bucket policy
binds that read access to this distribution and account, and the runtime role
cannot list the bucket or grant public ACLs. The runtime role may read product
objects only to create temporary presigned GET URLs in S3-presigned mode.

For an existing private bucket that must serve images before CloudFront is
available, deploy
[`infrastructure/aws/product-media-s3-access.yml`](../../infrastructure/aws/product-media-s3-access.yml).
It only attaches the runtime role's prefix-scoped S3 policy; it creates no
bucket and no public access. Use the existing `ProductMediaBucketName` and
`ProductMediaRuntimeRoleName` values. Keep `STAGING_DEPLOY_ENABLED=false` until
the application configuration and staging deployment are separately approved.

Configure these values in `/etc/emebel/staging-app.env` for staging and in the
production environment file used by Docker Compose:

```dotenv
AWS_REGION=
PRODUCT_MEDIA_BUCKET=
PRODUCT_MEDIA_BASE_URL=
PRODUCT_MEDIA_DELIVERY_MODE=cloudfront
IMAGE_CDN_ORIGINS=
```

In CloudFront mode, `PRODUCT_MEDIA_BASE_URL` must be the HTTPS origin returned
by the CloudFront stack. In S3-presigned mode, use the application's HTTPS
origin instead. The base URL is automatically included in the application's
image CSP. Keep `IMAGE_CDN_ORIGINS` for any other trusted image origins.

## Upload and cleanup behavior

- Upload policies expire after 10 minutes and bind the declared MIME type and
  exact file size (maximum 10 MiB).
- Supported formats are JPEG, PNG, WebP, and AVIF.
- The API accepts only upload intents belonging to the product being edited;
  pending objects are not served from the CDN.
- Reordering uses the request array order, and the first image remains the
  legacy `image` field for existing storefront consumers.
- Removed managed images and abandoned uploads are queued for retryable
  deletion. The application cleanup worker processes due entries once per
  minute; the bucket lifecycle rule also expires unattached uploads.
- The migration backfills `materials` from the existing `material` field and
  creates an initial gallery image from each legacy `image` URL.

## Operations and cost

The template enables S3 request metrics for `products/`, S3 server access
logging, and CloudFront standard access logging. Both access-log streams go to
the separate `ProductMediaLogBucket`; cookies are excluded from CloudFront logs.
That bucket keeps public access blocked and uses SSE-S3. ACLs remain enabled
with `BucketOwnerPreferred` because CloudFront legacy standard logging requires
ACL support. The log bucket is not configured to log itself, avoiding a
recursive log loop. No log-expiration lifecycle is configured, so log storage
continues to grow until logs are explicitly removed or a retention policy is
approved and added.

S3 server access logs are best-effort and can be delayed; they are not a
complete accounting record. Configure CloudTrail S3 data events separately for
this bucket and retain the CloudTrail destination encrypted; this stack does
not configure CloudTrail. CloudWatch request metrics, S3 storage and requests,
versioned object retention, log storage, CloudFront requests, presigned-read
redirects, and data transfer are billable. Presigned GET URLs are bearer
credentials and expire after five minutes. Review the current
[Amazon S3 pricing](https://aws.amazon.com/s3/pricing/) and
[Amazon CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/) for
the selected region, request volume, and transfer profile.
