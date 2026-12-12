#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "$#" -ne 4 ]]; then
  echo "Expected the staging repository, rollback image ID, and target image tags." >&2
  exit 2
fi

repository="$1"
rollback_image_id="$2"
app_image_tag="$3"
migration_image_tag="$4"

if [[ ! "$repository" =~ ^[0-9]{12}\.dkr\.ecr\.[a-z0-9-]+\.amazonaws\.com/emebel-staging$ ||
      ! "$rollback_image_id" =~ ^sha256:[0-9a-f]{64}$ ||
      ! "$app_image_tag" =~ ^sha-[0-9a-f]{40}-[0-9]+-[0-9]+$ ||
      ! "$migration_image_tag" =~ ^migrate-[0-9a-f]{40}-[0-9]+-[0-9]+$ ]]; then
  echo "Invalid staging image cleanup target." >&2
  exit 2
fi
if [[ "${app_image_tag#sha-}" != "${migration_image_tag#migrate-}" ]]; then
  echo "The target application and migration tags must identify the same release." >&2
  exit 2
fi

image_refs="$(sudo docker image ls --format '{{.Repository}}:{{.Tag}}' "$repository")"
removed_count=0
retained_count=0

while IFS= read -r image_ref; do
  [[ -n "$image_ref" ]] || continue
  tag="${image_ref#"$repository:"}"
  if [[ ! "$image_ref" == "$repository:"* ||
        ! "$tag" =~ ^(sha|migrate)-[0-9a-f]{40}(-[0-9]+-[0-9]+)?$ ]]; then
    continue
  fi

  if [[ "$tag" == "$app_image_tag" || "$tag" == "$migration_image_tag" ]]; then
    retained_count=$((retained_count + 1))
    continue
  fi

  image_id="$(sudo docker image inspect --format '{{.Id}}' "$image_ref")"
  if [[ ! "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    echo "Could not verify image identity for staging tag $tag." >&2
    exit 1
  fi
  if [[ "$image_id" == "$rollback_image_id" ]]; then
    retained_count=$((retained_count + 1))
    continue
  fi

  container_ids="$(sudo docker ps --all --quiet --filter "ancestor=$image_id")"
  if [[ -n "$container_ids" ]]; then
    retained_count=$((retained_count + 1))
    continue
  fi

  printf 'Removing unused staging image tag %s\n' "$tag" >&2
  sudo docker image rm "$image_ref" >/dev/null
  removed_count=$((removed_count + 1))
done <<< "$image_refs"

printf 'Staging image cleanup complete: removed %s unused tags; retained %s protected tags.\n' \
  "$removed_count" "$retained_count"
