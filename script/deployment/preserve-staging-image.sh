#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "$#" -ne 3 ]]; then
  echo "Expected the live container ID, SHA, and image ID." >&2
  exit 2
fi

container_id="$1"
expected_sha="$2"
expected_image_id="$3"
if [[ ! "$container_id" =~ ^[0-9a-f]{12,64}$ ||
      ! "$expected_sha" =~ ^[0-9a-f]{40}$ ||
      ! "$expected_image_id" =~ ^sha256:[0-9a-f]{64}$ ]]; then
  echo "Invalid live container or rollback image identity." >&2
  exit 2
fi

live_sha="$(sudo docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$container_id")"
live_image_id="$(sudo docker inspect --format '{{.Image}}' "$container_id")"
if [[ "$live_sha" != "$expected_sha" || "$live_image_id" != "$expected_image_id" ]]; then
  echo "The live staging image changed after preflight; deployment was not started." >&2
  exit 1
fi

sudo docker image inspect "$expected_image_id" >/dev/null
sudo docker image tag "$expected_image_id" emebel-staging-rollback:previous
printf 'PRESERVED_ROLLBACK_IMAGE_ID=%s\n' "$expected_image_id"
