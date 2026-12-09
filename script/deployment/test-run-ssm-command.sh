#!/usr/bin/env bash
set -euo pipefail

script_directory="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
temporary_directory="$(mktemp -d)"
trap 'rm -rf -- "$temporary_directory"' EXIT

fake_bin="$temporary_directory/bin"
mkdir -p "$fake_bin"
cat > "$fake_bin/aws" <<'AWS'
#!/usr/bin/env bash
set -euo pipefail

if [[ "$1" == "ssm" && "$2" == "send-command" ]]; then
  while (($#)); do
    if [[ "$1" == "--cli-input-json" ]]; then
      payload="${2#file://}"
      jq -e '.CloudWatchOutputConfig.CloudWatchOutputEnabled == true and
        .CloudWatchOutputConfig.CloudWatchLogGroupName == "/emebel/staging/deploy"' "$payload" >/dev/null
    fi
    shift
  done
  printf '12345678-1234-1234-1234-123456789012\n'
  exit 0
fi

if [[ "$1" == "ssm" && "$2" == "get-command-invocation" ]]; then
  cat "$SSM_TEST_INVOCATION"
  exit 0
fi

echo "Unexpected AWS CLI command in the SSM helper test." >&2
exit 2
AWS
chmod +x "$fake_bin/aws"

if ! command -v jq >/dev/null 2>&1; then
  cat > "$fake_bin/jq" <<'JQ'
#!/usr/bin/env python3
import json
import os
import sys

args = sys.argv[1:]
if "-n" in args:
    values = {}
    for index, value in enumerate(args[:-1]):
        if value == "--arg":
            values[args[index + 1]] = args[index + 2]
    payload = {
        "InstanceIds": [values["instance"]],
        "DocumentName": "AWS-RunShellScript",
        "Parameters": {
            "commands": [values["command"]],
            "executionTimeout": [values["execution_timeout"]],
        },
        "CloudWatchOutputConfig": {
            "CloudWatchOutputEnabled": True,
            "CloudWatchLogGroupName": values["log_group"],
        },
        "TimeoutSeconds": 600,
        "Comment": values["comment"],
    }
    print(json.dumps(payload))
    sys.exit(0)

if "-e" in args:
    with open(args[-1], encoding="utf-8") as payload_file:
        payload = json.load(payload_file)
    sys.exit(0 if payload["CloudWatchOutputConfig"]["CloudWatchOutputEnabled"] and
              payload["CloudWatchOutputConfig"]["CloudWatchLogGroupName"] == "/emebel/staging/deploy" else 1)

expression_index = next(index for index, value in enumerate(args) if value.startswith("."))
expression = args[expression_index]
input_path = next((value for value in args[expression_index + 1:] if os.path.isfile(value)), None)
input_text = open(input_path, encoding="utf-8").read() if input_path else sys.stdin.read()
document = json.loads(input_text)
selector, _, fallback = expression.partition(" // ")
value = document.get(selector[1:])
if value is None and fallback:
    value = json.loads(fallback) if fallback.startswith('"') else int(fallback)
print(value if isinstance(value, str) else json.dumps(value))
JQ
  chmod +x "$fake_bin/jq"
fi
if ! command -v node >/dev/null 2>&1; then
  cat > "$fake_bin/node" <<'NODE'
#!/usr/bin/env python3
import json
import re
import sys

expected_sha = sys.argv[2]
invocation = json.load(sys.stdin)
output = invocation.get("StandardOutputContent", "")
match = re.findall(r"^DEPLOYED_LIVE_SHA=([0-9a-f]{40})$", output, re.MULTILINE)
live_sha = match[-1] if match else None
if invocation.get("Status") != "Success":
    result = {"disposition": "pending"}
elif invocation.get("ResponseCode") != 0:
    result = {"disposition": "failed", "reason": "nonzero_response_code"}
elif not output.strip():
    result = {"disposition": "failed", "reason": "empty_output"}
elif live_sha == expected_sha:
    result = {"disposition": "verified", "liveSha": live_sha}
else:
    result = {"disposition": "failed", "reason": "revision_mismatch", "liveSha": live_sha}
print(json.dumps(result))
NODE
  chmod +x "$fake_bin/node"
fi

expected_sha="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
script_file="$script_directory/read-staging-state.sh"

cat > "$temporary_directory/empty.json" <<'JSON'
{"Status":"Success","ResponseCode":0,"StandardOutputContent":"","StandardErrorContent":""}
JSON
if PATH="$fake_bin:$PATH" SSM_TEST_INVOCATION="$temporary_directory/empty.json" \
  bash "$script_directory/run-ssm-command.sh" \
    ap-southeast-2 i-0123456789abcdef0 /emebel/staging/deploy 120 \
    "$script_file" DEPLOYED_LIVE_SHA "$expected_sha" "empty-output-test" \
    > "$temporary_directory/empty.out" 2>&1; then
  echo "The SSM helper accepted a successful invocation with empty output." >&2
  exit 1
fi
if ! grep -q "empty stdout" "$temporary_directory/empty.out"; then
  cat "$temporary_directory/empty.out" >&2
  exit 1
fi

cat > "$temporary_directory/mismatch.json" <<JSON
{"Status":"Success","ResponseCode":0,"StandardOutputContent":"DEPLOYED_LIVE_SHA=$(printf 'b%.0s' {1..40})\\n","StandardErrorContent":""}
JSON
if PATH="$fake_bin:$PATH" SSM_TEST_INVOCATION="$temporary_directory/mismatch.json" \
  bash "$script_directory/run-ssm-command.sh" \
    ap-southeast-2 i-0123456789abcdef0 /emebel/staging/deploy 120 \
    "$script_file" DEPLOYED_LIVE_SHA "$expected_sha" "sha-mismatch-test" \
    > "$temporary_directory/mismatch.out" 2>&1; then
  echo "The SSM helper accepted an unexpected live SHA." >&2
  exit 1
fi
if ! grep -q "failed SHA verification" "$temporary_directory/mismatch.out"; then
  cat "$temporary_directory/mismatch.out" >&2
  exit 1
fi

cat > "$temporary_directory/verified.json" <<JSON
{"Status":"Success","ResponseCode":0,"StandardOutputContent":"DEPLOYED_LIVE_SHA=$expected_sha\\n","StandardErrorContent":""}
JSON
verified_output="$(PATH="$fake_bin:$PATH" SSM_TEST_INVOCATION="$temporary_directory/verified.json" \
  bash "$script_directory/run-ssm-command.sh" \
    ap-southeast-2 i-0123456789abcdef0 /emebel/staging/deploy 120 \
    "$script_file" DEPLOYED_LIVE_SHA "$expected_sha" "sha-verified-test")"
grep -q "DEPLOYED_LIVE_SHA=$expected_sha" <<< "$verified_output"

echo "SSM command helper simulations passed: empty output, SHA mismatch, and verified output."
