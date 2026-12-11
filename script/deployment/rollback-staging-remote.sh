#!/usr/bin/env bash
set -Eeuo pipefail

for name in DEPLOY_SHA DEPLOY_RELEASE_ID PREVIOUS_SHA PREVIOUS_IMAGE_ID MIGRATION_IMAGE_TAG STAGING_ECR_REPOSITORY_URI; do
  if [[ -z "${!name:-}" ]]; then
    echo "Required rollback setting is missing: $name." >&2
    exit 2
  fi
done

if [[ ! "$DEPLOY_SHA" =~ ^[0-9a-f]{40}$ ||
      ! "$DEPLOY_RELEASE_ID" =~ ^${DEPLOY_SHA}-[0-9]+-[0-9]+$ ||
      ! "$PREVIOUS_SHA" =~ ^[0-9a-f]{40}$ ||
      ! "$PREVIOUS_IMAGE_ID" =~ ^sha256:[0-9a-f]{64}$ ||
      ! "$MIGRATION_IMAGE_TAG" =~ ^migrate-${DEPLOY_SHA}-[0-9]+-[0-9]+$ ||
      ! "$STAGING_ECR_REPOSITORY_URI" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/[a-z0-9._/-]+$ ]]; then
  echo "Invalid rollback revision or image configuration." >&2
  exit 2
fi

staging_path="/home/ubuntu/emebel"
app_env="/etc/emebel/staging-app.env"
migration_env="/etc/emebel/staging-migrate.env"
release_root="${staging_path%/}-staging-releases"
release_dir="$release_root/$DEPLOY_RELEASE_ID"
nginx_target="/etc/nginx/sites-available/emebel-staging"
nginx_enabled="/etc/nginx/sites-enabled/emebel-staging"
nginx_previous="$release_dir/nginx/emebel-staging.previous.conf"
nginx_modified="$release_dir/nginx/emebel-staging.modified.marker"
command -v docker >/dev/null
command -v curl >/dev/null
sudo -n test -r "$app_env"
sudo -n test -r "$migration_env"

restore_staging_nginx_config() {
  if [[ ! -e "$nginx_modified" ]]; then
    return 0
  fi
  if [[ ! -r "$nginx_previous" ]]; then
    echo "The staging Nginx modification marker exists but the previous configuration is unavailable." >&2
    return 1
  fi
  if [[ ! -L "$nginx_enabled" ||
        "$(readlink -f "$nginx_enabled")" != "$nginx_target" ]]; then
    echo "The active staging Nginx site does not match the approved configuration path." >&2
    return 1
  fi
  if ! sudo install -m 0644 "$nginx_previous" "$nginx_target"; then
    echo "Could not restore the previous staging Nginx configuration." >&2
    return 1
  fi
  if ! sudo nginx -t; then
    echo "The restored staging Nginx configuration failed validation." >&2
    return 1
  fi
  if ! sudo systemctl reload nginx; then
    echo "Could not reload Nginx with the previous staging configuration." >&2
    return 1
  fi
  if ! sudo rm -f -- "$nginx_modified"; then
    echo "Could not clear the staging Nginx modification marker after rollback." >&2
    return 1
  fi
}

containers="$(sudo docker ps --quiet \
  --filter "label=com.docker.compose.project=emebel-staging" \
  --filter "label=com.docker.compose.service=app")"
container_ids=()
read -r -a container_ids <<< "$containers"
if [[ "${#container_ids[@]}" -eq 1 ]]; then
  current_container="${container_ids[0]}"
  current_sha="$(sudo docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$current_container")"
  current_image_id="$(sudo docker inspect --format '{{.Image}}' "$current_container")"
  if [[ "$current_sha" == "$PREVIOUS_SHA" && "$current_image_id" == "$PREVIOUS_IMAGE_ID" ]]; then
    if ! restore_staging_nginx_config; then
      exit 1
    fi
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
      echo "The unchanged staging application is not healthy after the failed deployment." >&2
      exit 1
    fi
    printf 'DEPLOYED_LIVE_SHA=%s\n' "$PREVIOUS_SHA"
    exit 0
  fi
fi

if [[ ! -r "$release_dir/docker-compose.staging.yml" ||
      ! -r "$release_dir/script/deployment/verify-live-revision.sh" ]]; then
  echo "The deployment revision's retained compose file or verifier is unavailable." >&2
  exit 1
fi

deploy_env="$release_dir/deploy.env"
umask 077
cat > "$deploy_env" <<EOF
STAGING_ECR_REPOSITORY_URI=$STAGING_ECR_REPOSITORY_URI
APP_IMAGE_TAG=sha-$PREVIOUS_SHA
MIGRATION_IMAGE_TAG=$MIGRATION_IMAGE_TAG
STAGING_APP_ENV_FILE=$app_env
STAGING_MIGRATE_ENV_FILE=$migration_env
EOF
chmod 600 "$deploy_env"

compose=(sudo docker compose --project-name emebel-staging --env-file "$app_env" --env-file "$deploy_env" -f "$release_dir/docker-compose.staging.yml")
"${compose[@]}" --profile migrate config --quiet

if ! restore_staging_nginx_config; then
  exit 1
fi

rollback_image_reference="$PREVIOUS_IMAGE_ID"
if ! sudo docker image inspect "$rollback_image_reference" >/dev/null 2>&1; then
  echo "The previous image ID is unavailable; trying the preserved local rollback tag." >&2
  rollback_image_reference="emebel-staging-rollback:previous"
fi
previous_image_revision="$(sudo docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$rollback_image_reference")"
if [[ "$previous_image_revision" != "$PREVIOUS_SHA" ]]; then
  echo "The preserved rollback image does not match the previously live revision." >&2
  exit 1
fi
sudo docker image tag "$rollback_image_reference" "${STAGING_ECR_REPOSITORY_URI}:sha-$PREVIOUS_SHA"
"${compose[@]}" up --detach --no-deps --force-recreate --pull never app

app_container="$("${compose[@]}" ps --quiet app)"
if [[ -z "$app_container" ]]; then
  echo "The staging app container was not found after rollback." >&2
  exit 1
fi
revision_output="$(sudo bash "$release_dir/script/deployment/verify-live-revision.sh" "$PREVIOUS_SHA" "$app_container")"
printf '%s\n' "$revision_output"
live_sha="$(sed -n 's/^LIVE_SHA=//p' <<< "$revision_output" | tail -n 1)"
if [[ "$live_sha" != "$PREVIOUS_SHA" ]]; then
  echo "The rollback container does not match the previously live revision." >&2
  exit 1
fi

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
  echo "The rolled-back staging application did not become healthy and ready." >&2
  exit 1
fi

printf 'DEPLOYED_LIVE_SHA=%s\n' "$PREVIOUS_SHA"
