#!/usr/bin/env bash
set -euo pipefail

containers="$(sudo docker ps --quiet \
  --filter "label=com.docker.compose.project=emebel-staging" \
  --filter "label=com.docker.compose.service=app")"
container_ids=()
read -r -a container_ids <<< "$containers"
if [[ "${#container_ids[@]}" -ne 1 ]]; then
  echo "Expected exactly one running staging app container." >&2
  exit 1
fi

container_id="${container_ids[0]}"
live_sha="$(sudo docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$container_id")"
image_id="$(sudo docker inspect --format '{{.Image}}' "$container_id")"
if [[ ! "$live_sha" =~ ^[0-9a-f]{40}$ || ! "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "The running staging container has no verifiable image revision or image ID." >&2
  exit 1
fi

printf 'LIVE_SHA=%s\n' "$live_sha"
printf 'LIVE_IMAGE_ID=%s\n' "$image_id"
