#!/usr/bin/env bash
set -Eeuo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
temporary_directory="$(mktemp -d)"
trap 'rm -rf -- "$temporary_directory"' EXIT

cat > "$temporary_directory/sudo" <<'EOF'
#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "$1" != "docker" ]]; then
  echo "Unexpected sudo command." >&2
  exit 1
fi
shift
printf '%s\n' "$*" >> "$MOCK_CALL_LOG"

if [[ "$1" == "inspect" && "$2" == "--format" ]]; then
  case "$3" in
    '{{ index .Config.Labels "org.opencontainers.image.revision" }}')
      printf '%s\n' "$MOCK_LIVE_SHA"
      ;;
    '{{.Image}}')
      printf '%s\n' "$MOCK_IMAGE_ID"
      ;;
    *)
      echo "Unexpected inspect format." >&2
      exit 1
      ;;
  esac
elif [[ "$1" == "image" && "$2" == "inspect" ]]; then
  [[ "${3:-}" == "$MOCK_IMAGE_ID" && "${MOCK_IMAGE_PRESENT:-true}" == "true" ]]
elif [[ "$1" == "image" && "$2" == "tag" ]]; then
  [[ "$3" == "$MOCK_IMAGE_ID" && "$4" == "emebel-staging-rollback:previous" ]]
else
  echo "Unexpected Docker invocation." >&2
  exit 1
fi
EOF
chmod +x "$temporary_directory/sudo"

export PATH="$temporary_directory:$PATH"
export MOCK_CALL_LOG="$temporary_directory/calls.log"
export MOCK_LIVE_SHA="$(printf 'a%.0s' {1..40})"
export MOCK_IMAGE_ID="sha256:$(printf '1%.0s' {1..64})"
container_id="$(printf 'c%.0s' {1..64})"

result="$(bash "$script_directory/preserve-staging-image.sh" "$container_id" "$MOCK_LIVE_SHA" "$MOCK_IMAGE_ID")"
[[ "$result" == "PRESERVED_ROLLBACK_IMAGE_ID=$MOCK_IMAGE_ID" ]]
grep -Fq "image tag $MOCK_IMAGE_ID emebel-staging-rollback:previous" "$MOCK_CALL_LOG"

: > "$MOCK_CALL_LOG"
if bash "$script_directory/preserve-staging-image.sh" "$container_id" "$(printf 'b%.0s' {1..40})" "$MOCK_IMAGE_ID" >/dev/null 2>&1; then
  echo "A changed live revision must prevent deployment." >&2
  exit 1
fi
if grep -Fq "image tag" "$MOCK_CALL_LOG"; then
  echo "The image must not be pinned when preflight identities differ." >&2
  exit 1
fi

echo "Staging rollback image preservation checks passed."
