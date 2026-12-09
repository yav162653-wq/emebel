#!/usr/bin/env bash
set -euo pipefail

if [[ "$#" -lt 8 ]]; then
  echo "Usage: run-ssm-command.sh REGION INSTANCE LOG_GROUP EXECUTION_TIMEOUT SCRIPT MARKER EXPECTED_SHA COMMENT [REMOTE_ENV=VALUE ...]" >&2
  exit 2
fi

region="$1"
instance_id="$2"
log_group="$3"
execution_timeout="$4"
script_file="$5"
marker="$6"
expected_sha="$7"
comment="$8"
shift 8

if [[ ! "$region" =~ ^[a-z0-9-]+$ ||
      ! "$instance_id" =~ ^i-[0-9a-f]+$ ||
      ! "$execution_timeout" =~ ^[1-9][0-9]*$ ||
      ! "$marker" =~ ^(LIVE_SHA|DEPLOYED_LIVE_SHA)$ ||
      ( "$expected_sha" != "-" && ! "$expected_sha" =~ ^[0-9a-f]{40}$ ) ||
      -z "$log_group" ||
      ! -r "$script_file" ]]; then
  echo "Invalid SSM deployment command configuration." >&2
  exit 2
fi

remote_environment=""
for assignment in "$@"; do
  if [[ ! "$assignment" =~ ^[A-Z_][A-Z0-9_]*=[A-Za-z0-9._:/-]+$ ]]; then
    echo "Invalid remote environment assignment." >&2
    exit 2
  fi
  printf -v quoted_assignment '%q' "$assignment"
  remote_environment+=" $quoted_assignment"
done

encoded_script="$(base64 < "$script_file" | tr -d '\n')"
printf -v encoded_assignment 'encoded_script=%q' "$encoded_script"
remote_command="$(cat <<EOF
set -eu
$encoded_assignment
temporary_script="\$(mktemp)"
trap 'rm -f "\$temporary_script"' EXIT
printf '%s' "\$encoded_script" | base64 --decode > "\$temporary_script"
test -s "\$temporary_script"
chmod 644 "\$temporary_script"
sudo -n -u ubuntu -H env$remote_environment bash "\$temporary_script"
EOF
)"

temporary_directory="$(mktemp -d)"
trap 'rm -rf -- "$temporary_directory"' EXIT
payload="$temporary_directory/send-command.json"
invocation_file="$temporary_directory/invocation.json"
error_file="$temporary_directory/aws-error.txt"

jq -n \
  --arg instance "$instance_id" \
  --arg log_group "$log_group" \
  --arg execution_timeout "$execution_timeout" \
  --arg command "$remote_command" \
  --arg comment "$comment" \
  '{
    InstanceIds: [$instance],
    DocumentName: "AWS-RunShellScript",
    Parameters: {
      commands: [$command],
      executionTimeout: [$execution_timeout]
    },
    CloudWatchOutputConfig: {
      CloudWatchOutputEnabled: true,
      CloudWatchLogGroupName: $log_group
    },
    TimeoutSeconds: 600,
    Comment: $comment
  }' > "$payload"

command_id="$(aws ssm send-command \
  --region "$region" \
  --cli-input-json "file://$payload" \
  --query 'Command.CommandId' \
  --output text)"
if [[ ! "$command_id" =~ ^[0-9a-f-]{36}$ ]]; then
  echo "SSM did not return a valid command ID." >&2
  exit 1
fi
echo "SSM command $command_id sent to the configured staging instance." >&2

poll_interval=10
poll_timeout=2700
poll_count=$((poll_timeout / poll_interval))
for ((attempt = 1; attempt <= poll_count; attempt += 1)); do
  if aws ssm get-command-invocation \
    --region "$region" \
    --command-id "$command_id" \
    --instance-id "$instance_id" \
    --plugin-name aws:runShellScript \
    --output json > "$invocation_file" 2> "$error_file"; then
    status="$(jq -r '.Status // "Unknown"' "$invocation_file")"
    case "$status" in
      Pending|InProgress|Delayed)
        if (( attempt % 6 == 0 )); then
          echo "SSM command $command_id is still $status." >&2
        fi
        ;;
      Success)
        response_code="$(jq -r '.ResponseCode // -1' "$invocation_file")"
        standard_output="$(jq -r '.StandardOutputContent // ""' "$invocation_file")"
        standard_error="$(jq -r '.StandardErrorContent // ""' "$invocation_file")"
        if [[ "$response_code" != "0" ]]; then
          echo "::error::SSM command $command_id returned Success with response code $response_code; inspect $log_group." >&2
          exit 1
        fi
        if [[ -z "${standard_output//[[:space:]]/}" ]]; then
          echo "::error::SSM command $command_id returned Success with empty stdout (stderr bytes: ${#standard_error}); inspect $log_group." >&2
          exit 1
        fi

        marker_value="$(sed -n "s/^${marker}=//p" <<< "$standard_output" | tail -n 1)"
        if [[ ! "$marker_value" =~ ^[0-9a-f]{40}$ ]]; then
          echo "::error::SSM command $command_id output is missing a valid $marker marker; inspect $log_group." >&2
          exit 1
        fi
        if [[ "$expected_sha" != "-" ]]; then
          classification="$(node "$(dirname "${BASH_SOURCE[0]}")/ssm-deploy-result.mjs" "$expected_sha" < "$invocation_file")"
          disposition="$(jq -r '.disposition' <<< "$classification")"
          if [[ "$disposition" != "verified" ]]; then
            reason="$(jq -r '.reason // "unknown"' <<< "$classification")"
            echo "::error::SSM command $command_id failed SHA verification ($reason); inspect $log_group." >&2
            exit 1
          fi
        fi
        printf '%s\n' "$standard_output"
        exit 0
        ;;
      Failed|Cancelled|TimedOut|Cancelling|Undeliverable|Terminated|DeliveryTimedOut|ExecutionTimedOut|InvalidPlatform|AccessDenied|NoInstancesInTag)
        response_code="$(jq -r '.ResponseCode // -1' "$invocation_file")"
        details="$(jq -r '.StatusDetails // ""' "$invocation_file")"
        standard_output="$(jq -r '.StandardOutputContent // ""' "$invocation_file")"
        standard_error="$(jq -r '.StandardErrorContent // ""' "$invocation_file")"
        echo "::error::SSM command $command_id ended with $status (response code $response_code, $details; stdout bytes ${#standard_output}, stderr bytes ${#standard_error}); inspect $log_group." >&2
        exit 1
        ;;
      *)
        echo "::error::SSM command $command_id returned unexpected status $status; inspect $log_group." >&2
        exit 1
        ;;
    esac
  elif ! grep -q 'InvocationDoesNotExist' "$error_file"; then
    cat "$error_file" >&2
    exit 1
  fi
  sleep "$poll_interval"
done

echo "::error::Timed out waiting for SSM command $command_id; inspect $log_group." >&2
exit 1
