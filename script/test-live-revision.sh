#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
verifier="$project_root/script/deployment/verify-live-revision.sh"
temp_dir="$(mktemp -d)"
trap 'rm -rf "$temp_dir"' EXIT

cat > "$temp_dir/docker" <<'DOCKER'
#!/usr/bin/env bash
set -euo pipefail
if [[ "${1:-}" != "inspect" ]]; then
  echo "Unexpected docker command." >&2
  exit 2
fi
printf '%s\n' "${MOCK_LIVE_SHA:-}"
DOCKER
chmod +x "$temp_dir/docker"
export PATH="$temp_dir:$PATH"

expected_sha="b6cb1e1ea5169e986d8b8ed9c70c82aa714af0e4"
stale_sha="c40baad035b56a61e1eeb67e084c69b602d5bd57"

matching_output="$(MOCK_LIVE_SHA="$expected_sha" bash "$verifier" "$expected_sha" app-container)"
if [[ "$matching_output" != "LIVE_SHA=$expected_sha" ]]; then
  echo "Matching live revision was not accepted." >&2
  exit 1
fi

if stale_output="$(MOCK_LIVE_SHA="$stale_sha" bash "$verifier" "$expected_sha" app-container 2>&1)"; then
  echo "A stale live revision was incorrectly accepted." >&2
  exit 1
fi
if ! grep -Fq "Live app revision mismatch: expected $expected_sha, found $stale_sha." <<< "$stale_output"; then
  echo "A stale live revision did not produce the expected diagnostic." >&2
  exit 1
fi

echo "Live revision verification tests passed (matching and stale container)."
