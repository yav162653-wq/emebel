#!/usr/bin/env bash
set -Eeuo pipefail

script_directory="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
temporary_directory="$(mktemp -d)"
trap 'rm -rf -- "$temporary_directory"' EXIT

cat > "$temporary_directory/sudo" <<'EOF'
#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "$1" != "docker" ]]; then
  echo "Unexpected command." >&2
  exit 1
fi
shift
printf '%s\n' "$*" >> "$MOCK_CALL_LOG"

case "$1" in
  image)
    case "$2" in
      ls)
        [[ "$3" == "--format" && "$4" == '{{.Repository}}:{{.Tag}}' && "$5" == "$MOCK_REPOSITORY" ]]
        printf '%s\n' \
          "$MOCK_REPOSITORY:sha-$MOCK_OLD_SHA-100-1" \
          "$MOCK_REPOSITORY:migrate-$MOCK_OLD_SHA-100-1" \
          "$MOCK_REPOSITORY:sha-$MOCK_ROLLBACK_SHA-90-1" \
          "$MOCK_REPOSITORY:sha-$MOCK_TARGET_SHA-200-1" \
          "$MOCK_REPOSITORY:migrate-$MOCK_TARGET_SHA-200-1" \
          "$MOCK_REPOSITORY:latest"
        ;;
      inspect)
        [[ "$3" == "--format" && "$4" == '{{.Id}}' ]]
        case "$5" in
          "$MOCK_REPOSITORY:sha-$MOCK_OLD_SHA-100-1") echo "$MOCK_OLD_APP_IMAGE_ID" ;;
          "$MOCK_REPOSITORY:migrate-$MOCK_OLD_SHA-100-1") echo "$MOCK_OLD_MIGRATION_IMAGE_ID" ;;
          "$MOCK_REPOSITORY:sha-$MOCK_ROLLBACK_SHA-90-1") echo "$MOCK_ROLLBACK_IMAGE_ID" ;;
          *) echo "Unexpected image inspection target." >&2; exit 1 ;;
        esac
        ;;
      rm)
        [[ "$3" == "$MOCK_REPOSITORY:sha-$MOCK_OLD_SHA-100-1" ||
           "$3" == "$MOCK_REPOSITORY:migrate-$MOCK_OLD_SHA-100-1" ]]
        ;;
      *)
        echo "Unexpected image operation." >&2
        exit 1
        ;;
    esac
    ;;
  ps)
    [[ "$2" == "--all" && "$3" == "--quiet" && "$4" == --filter ]]
    case "$5" in
      "ancestor=$MOCK_OLD_MIGRATION_IMAGE_ID") echo "production-container-id" ;;
      "ancestor=$MOCK_OLD_APP_IMAGE_ID") ;;
      *) echo "Unexpected container filter." >&2; exit 1 ;;
    esac
    ;;
  *)
    echo "Unexpected Docker invocation." >&2
    exit 1
    ;;
esac
EOF
chmod +x "$temporary_directory/sudo"

export PATH="$temporary_directory:$PATH"
export MOCK_CALL_LOG="$temporary_directory/calls.log"
export MOCK_REPOSITORY="203376972075.dkr.ecr.ap-southeast-2.amazonaws.com/emebel-staging"
export MOCK_OLD_SHA="$(printf 'a%.0s' {1..40})"
export MOCK_ROLLBACK_SHA="$(printf 'b%.0s' {1..40})"
export MOCK_TARGET_SHA="$(printf 'c%.0s' {1..40})"
export MOCK_OLD_APP_IMAGE_ID="sha256:$(printf '1%.0s' {1..64})"
export MOCK_OLD_MIGRATION_IMAGE_ID="sha256:$(printf '2%.0s' {1..64})"
export MOCK_ROLLBACK_IMAGE_ID="sha256:$(printf '3%.0s' {1..64})"

result="$(bash "$script_directory/cleanup-stale-staging-images.sh" \
  "$MOCK_REPOSITORY" \
  "$MOCK_ROLLBACK_IMAGE_ID" \
  "sha-$MOCK_TARGET_SHA-200-1" \
  "migrate-$MOCK_TARGET_SHA-200-1")"

[[ "$result" == "Staging image cleanup complete: removed 1 unused tags; retained 4 protected tags." ]]
grep -Fq "image rm $MOCK_REPOSITORY:sha-$MOCK_OLD_SHA-100-1" "$MOCK_CALL_LOG"
! grep -Fq "image rm $MOCK_REPOSITORY:migrate-$MOCK_OLD_SHA-100-1" "$MOCK_CALL_LOG"
! grep -Fq "image rm $MOCK_REPOSITORY:sha-$MOCK_ROLLBACK_SHA-90-1" "$MOCK_CALL_LOG"
! grep -Fq "image rm $MOCK_REPOSITORY:sha-$MOCK_TARGET_SHA-200-1" "$MOCK_CALL_LOG"
! grep -Fq "image rm $MOCK_REPOSITORY:migrate-$MOCK_TARGET_SHA-200-1" "$MOCK_CALL_LOG"
! grep -Fq "image rm $MOCK_REPOSITORY:latest" "$MOCK_CALL_LOG"

if bash "$script_directory/cleanup-stale-staging-images.sh" \
  "203376972075.dkr.ecr.ap-southeast-2.amazonaws.com/emebel-production" \
  "$MOCK_ROLLBACK_IMAGE_ID" \
  "sha-$MOCK_TARGET_SHA-200-1" \
  "migrate-$MOCK_TARGET_SHA-200-1" >/dev/null 2>&1; then
  echo "A non-staging repository must be rejected." >&2
  exit 1
fi

echo "Staging image cleanup checks passed."
