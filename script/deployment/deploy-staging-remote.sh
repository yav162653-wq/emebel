#!/usr/bin/env bash
set -Eeuo pipefail

for name in DEPLOY_SHA DEPLOY_RELEASE_ID APP_IMAGE_TAG MIGRATION_IMAGE_TAG PREVIOUS_SHA PREVIOUS_IMAGE_ID STAGING_AWS_ACCOUNT_ID AWS_REGION STAGING_ECR_REPOSITORY_URI; do
  if [[ -z "${!name:-}" ]]; then
    echo "Required deployment setting is missing: $name." >&2
    exit 2
  fi
done

if [[ ! "$DEPLOY_SHA" =~ ^[0-9a-f]{40}$ ||
      ! "$DEPLOY_RELEASE_ID" =~ ^${DEPLOY_SHA}-[0-9]+-[0-9]+$ ||
      ! "$APP_IMAGE_TAG" =~ ^sha-${DEPLOY_SHA}-[0-9]+-[0-9]+$ ||
      ! "$MIGRATION_IMAGE_TAG" =~ ^migrate-${DEPLOY_SHA}-[0-9]+-[0-9]+$ ||
      ! "$PREVIOUS_SHA" =~ ^[0-9a-f]{40}$ ||
      ! "$PREVIOUS_IMAGE_ID" =~ ^sha256:[0-9a-f]{64}$ ||
      ! "$STAGING_AWS_ACCOUNT_ID" =~ ^[0-9]{12}$ ||
      ! "$AWS_REGION" =~ ^[a-z0-9-]+$ ||
      ! "$STAGING_ECR_REPOSITORY_URI" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/[a-z0-9._/-]+$ ]]; then
  echo "Invalid deployment target or image configuration." >&2
  exit 2
fi

staging_path="/home/ubuntu/emebel"
app_env="/etc/emebel/staging-app.env"
migration_env="/etc/emebel/staging-migrate.env"
nginx_target="/etc/nginx/sites-available/emebel-staging"
nginx_enabled="/etc/nginx/sites-enabled/emebel-staging"
release_root="${staging_path%/}-staging-releases"
release_dir="$release_root/$DEPLOY_RELEASE_ID"
temporary_directory=""
current_step="initialization"

cleanup() {
  if [[ -n "$temporary_directory" && -d "$temporary_directory" ]]; then
    rm -rf -- "$temporary_directory"
  fi
}
finish() {
  status=$?
  if [[ "$status" -ne 0 ]]; then
    echo "Staging deployment failed during: $current_step." >&2
  fi
  cleanup
  exit "$status"
}
trap finish EXIT

current_step="checking host prerequisites"
command -v aws >/dev/null
command -v curl >/dev/null
command -v tar >/dev/null
command -v docker >/dev/null
sudo -n test -r "$app_env"
sudo -n test -r "$migration_env"
test -r "$staging_path/docker-compose.staging.yml"

caller_account="$(aws sts get-caller-identity --query Account --output text)"
if [[ "$caller_account" != "$STAGING_AWS_ACCOUNT_ID" ]]; then
  echo "The EC2 instance profile resolved to an unexpected AWS account." >&2
  exit 1
fi

current_step="downloading the immutable source revision"
mkdir -p "$release_root"
if [[ -e "$release_dir" ]]; then
  echo "The immutable deployment release directory already exists." >&2
  exit 1
fi
mkdir "$release_dir"
mapfile -t release_directories < <(
  find "$release_root" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' |
    sort -rn |
    cut -d' ' -f2-
)
for old_release in "${release_directories[@]:5}"; do
  old_release_id="${old_release##*/}"
  if [[ "$old_release" == "$release_root/"* &&
        "$old_release_id" =~ ^[0-9a-f]{40}-[0-9]+-[0-9]+$ &&
        "$old_release" != "$release_dir" ]]; then
    rm -rf -- "$old_release"
  fi
done
temporary_directory="$(mktemp -d /tmp/emebel-staging-deploy.XXXXXX)"
curl --fail --location --silent --show-error --retry 3 \
  "https://codeload.github.com/yav162653-wq/emebel/tar.gz/${DEPLOY_SHA}" \
  --output "$temporary_directory/source.tar.gz"
tar -xzf "$temporary_directory/source.tar.gz" --strip-components=1 -C "$release_dir"

if [[ ! -r "$release_dir/docker-compose.staging.yml" ||
      ! -r "$release_dir/script/deployment/verify-live-revision.sh" ||
      ! -r "$release_dir/script/deployment/preserve-staging-image.sh" ||
      ! -r "$release_dir/nginx/emebel-staging.conf" ]]; then
  echo "The deployment revision is missing a required staging deployment file." >&2
  exit 1
fi

deploy_env="$release_dir/deploy.env"
umask 077
cat > "$deploy_env" <<EOF
STAGING_ECR_REPOSITORY_URI=$STAGING_ECR_REPOSITORY_URI
APP_IMAGE_TAG=$APP_IMAGE_TAG
MIGRATION_IMAGE_TAG=$MIGRATION_IMAGE_TAG
STAGING_APP_ENV_FILE=$app_env
STAGING_MIGRATE_ENV_FILE=$migration_env
EOF
chmod 600 "$deploy_env"

compose=(sudo docker compose --project-name emebel-staging --env-file "$app_env" --env-file "$deploy_env" -f "$release_dir/docker-compose.staging.yml")
current_step="validating compose configuration and Valkey"
"${compose[@]}" --profile migrate config --quiet
valkey_container="$("${compose[@]}" ps --quiet valkey)"
if [[ -z "$valkey_container" ||
      "$(sudo docker inspect --format '{{.State.Health.Status}}' "$valkey_container")" != "healthy" ]]; then
  echo "The existing staging Valkey service is not healthy." >&2
  exit 1
fi

current_step="preserving the previous application image for rollback"
app_container="$("${compose[@]}" ps --quiet app)"
if [[ -z "$app_container" ]]; then
  echo "The running staging app container was not found before deployment." >&2
  exit 1
fi
sudo bash "$release_dir/script/deployment/preserve-staging-image.sh" \
  "$app_container" "$PREVIOUS_SHA" "$PREVIOUS_IMAGE_ID"

current_step="removing unused images from the staging repository"
sudo bash "$release_dir/script/deployment/cleanup-stale-staging-images.sh" \
  "$STAGING_ECR_REPOSITORY_URI" "$PREVIOUS_IMAGE_ID" "$APP_IMAGE_TAG" "$MIGRATION_IMAGE_TAG"

current_step="authenticating to the immutable ECR repository"
registry="${STAGING_ECR_REPOSITORY_URI%%/*}"
aws ecr get-login-password --region "$AWS_REGION" |
  sudo docker login --username AWS --password-stdin "$registry" >/dev/null

current_step="pulling immutable application and migration images"
if ! "${compose[@]}" --profile migrate pull app migrate >"$temporary_directory/image-pull.log" 2>&1; then
  tail -n 40 "$temporary_directory/image-pull.log" >&2
  exit 1
fi
app_image="${STAGING_ECR_REPOSITORY_URI}:${APP_IMAGE_TAG}"
image_revision="$(sudo docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$app_image")"
if [[ "$image_revision" != "$DEPLOY_SHA" ]]; then
  echo "The pulled application image does not carry the requested source revision." >&2
  exit 1
fi
migration_image="${STAGING_ECR_REPOSITORY_URI}:${MIGRATION_IMAGE_TAG}"
migration_revision="$(sudo docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$migration_image")"
if [[ "$migration_revision" != "$DEPLOY_SHA" ]]; then
  echo "The pulled migration image does not carry the requested source revision." >&2
  exit 1
fi

current_step="applying database migrations"
if ! "${compose[@]}" --profile migrate run --rm migrate >"$temporary_directory/migration.log" 2>&1; then
  tail -n 80 "$temporary_directory/migration.log" >&2
  exit 1
fi

current_step="recreating the staging application"
"${compose[@]}" up --detach --no-deps --force-recreate app

current_step="verifying the new live revision"
app_container="$("${compose[@]}" ps --quiet app)"
if [[ -z "$app_container" ]]; then
  echo "The staging app container was not found after deployment." >&2
  exit 1
fi
revision_output="$(sudo bash "$release_dir/script/deployment/verify-live-revision.sh" "$DEPLOY_SHA" "$app_container")"
printf '%s\n' "$revision_output"
live_sha="$(sed -n 's/^LIVE_SHA=//p' <<< "$revision_output" | tail -n 1)"
if [[ "$live_sha" != "$DEPLOY_SHA" ]]; then
  echo "The running application revision does not match the requested deployment." >&2
  exit 1
fi

current_step="waiting for application health and readiness"
ready=false
for attempt in $(seq 1 36); do
  if curl --fail --silent --show-error --max-time 5 -o /dev/null http://127.0.0.1:5000/api/health &&
     curl --fail --silent --show-error --max-time 5 -o /dev/null http://127.0.0.1:5000/api/ready; then
    ready=true
    break
  fi
  sleep 5
done
if [[ "$ready" != true ]]; then
  echo "The staging application did not become healthy and ready." >&2
  exit 1
fi

current_step="rechecking the live revision after readiness"
app_container="$("${compose[@]}" ps --quiet app)"
if [[ -z "$app_container" ]]; then
  echo "The staging app container disappeared after readiness checks." >&2
  exit 1
fi
revision_output="$(sudo bash "$release_dir/script/deployment/verify-live-revision.sh" "$DEPLOY_SHA" "$app_container")"
printf '%s\n' "$revision_output"
live_sha="$(sed -n 's/^LIVE_SHA=//p' <<< "$revision_output" | tail -n 1)"
if [[ "$live_sha" != "$DEPLOY_SHA" ]]; then
  echo "The live application revision changed after readiness checks." >&2
  exit 1
fi

restore_staging_nginx_config() {
  if [[ ! -r "$release_dir/nginx/emebel-staging.previous.conf" ]]; then
    echo "The previous staging Nginx configuration is unavailable." >&2
    return 1
  fi
  if ! sudo install -m 0644 "$release_dir/nginx/emebel-staging.previous.conf" "$nginx_target"; then
    echo "Could not restore the previous staging Nginx configuration." >&2
    return 1
  fi
  if ! sudo nginx -t; then
    echo "The restored staging Nginx configuration failed validation." >&2
    return 1
  fi
  if ! sudo systemctl reload nginx; then
    echo "Could not reload Nginx with its previous staging configuration." >&2
    return 1
  fi
  sudo rm -f -- "$release_dir/nginx/emebel-staging.modified.marker"
}

current_step="installing the source-controlled staging Nginx configuration"
if [[ ! -L "$nginx_enabled" ||
      "$(readlink -f "$nginx_enabled")" != "$nginx_target" ]]; then
  echo "The active staging Nginx site does not match the approved configuration path." >&2
  exit 1
fi
sudo -n test -r "$nginx_target"
if ! sudo mkdir -p "$release_dir/nginx"; then
  echo "Could not prepare staging Nginx backup storage." >&2
  exit 1
fi
if ! sudo cp -- "$nginx_target" "$release_dir/nginx/emebel-staging.previous.conf"; then
  echo "Could not preserve the previous staging Nginx configuration." >&2
  exit 1
fi
sudo chmod 0644 "$release_dir/nginx/emebel-staging.previous.conf"
if ! sudo touch "$release_dir/nginx/emebel-staging.modified.marker"; then
  echo "Could not create the staging Nginx modification marker." >&2
  exit 1
fi
sudo chmod 0644 "$release_dir/nginx/emebel-staging.modified.marker"
if ! sudo install -m 0644 "$release_dir/nginx/emebel-staging.conf" "$nginx_target"; then
  echo "Could not install the source-controlled staging Nginx configuration; restoring the previous configuration." >&2
  restore_staging_nginx_config || exit 1
  exit 1
fi
if ! sudo nginx -t; then
  echo "The source-controlled staging Nginx configuration failed validation; restoring the previous configuration." >&2
  restore_staging_nginx_config || exit 1
  exit 1
fi
if ! sudo systemctl reload nginx; then
  echo "Could not reload Nginx with the source-controlled staging configuration; restoring the previous configuration." >&2
  restore_staging_nginx_config || exit 1
  exit 1
fi

printf 'DEPLOYED_LIVE_SHA=%s\n' "$live_sha"
