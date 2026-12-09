#!/usr/bin/env bash
set -euo pipefail

expected_sha="${1:-}"
container_id="${2:-}"

if [[ ! "$expected_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Expected deployment SHA must be a full 40-character commit hash." >&2
  exit 2
fi
if [[ -z "$container_id" ]]; then
  echo "A running app container ID is required." >&2
  exit 2
fi

if ! actual_sha="$(docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$container_id")"; then
  echo "Could not read the running app container revision." >&2
  exit 2
fi

printf 'LIVE_SHA=%s\n' "$actual_sha"
if [[ "$actual_sha" != "$expected_sha" ]]; then
  echo "Live app revision mismatch: expected $expected_sha, found ${actual_sha:-missing}." >&2
  exit 1
fi
