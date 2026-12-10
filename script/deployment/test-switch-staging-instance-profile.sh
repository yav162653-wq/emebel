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

state_file="${STAGING_PROFILE_TEST_STATE:?}"
target_arn="arn:aws:iam::203376972075:instance-profile/emebel-staging-runtime"
previous_arn="arn:aws:iam::203376972075:instance-profile/emebel-backups-prod"
current_arn="$(cat "$state_file")"

case "$1 $2" in
  "sts get-caller-identity")
    printf '203376972075\n'
    ;;
  "ec2 describe-instances")
    printf 'running\n'
    ;;
  "iam get-instance-profile")
    printf '{"InstanceProfile":{"Arn":"%s","Roles":[{"RoleName":"emebel-staging-runtime"}]}}\n' "$target_arn"
    ;;
  "ec2 describe-iam-instance-profile-associations")
    association_name="${current_arn##*/}"
    printf '{"IamInstanceProfileAssociations":[{"AssociationId":"iip-assoc-12345678","State":"associated","IamInstanceProfile":{"Arn":"%s","Name":"%s"}}]}\n' "$current_arn" "$association_name"
    ;;
  "ec2 replace-iam-instance-profile-association")
    profile_arg=""
    while (($#)); do
      if [[ "$1" == "--iam-instance-profile" ]]; then
        profile_arg="$2"
        shift 2
      else
        shift
      fi
    done
    case "$profile_arg" in
      "Arn=$target_arn")
        printf '%s' "$target_arn" > "$state_file"
        if [[ "${STAGING_PROFILE_TEST_MODE:-success}" == "replace-then-error" ]]; then
          echo "Simulated response loss after profile replacement." >&2
          exit 1
        fi
        ;;
      "Arn=$previous_arn") printf '%s' "$previous_arn" > "$state_file" ;;
      *) echo "Unexpected instance profile ARN." >&2; exit 2 ;;
    esac
    printf '{"IamInstanceProfileAssociation":{"AssociationId":"iip-assoc-12345678","State":"associating"}}\n'
    ;;
  "ssm describe-instance-information")
    if [[ "$current_arn" == "$target_arn" && "${STAGING_PROFILE_TEST_MODE:-success}" == "offline-target" ]]; then
      printf 'ConnectionLost\n'
    else
      printf 'Online\n'
    fi
    ;;
  "ssm send-command")
    payload=""
    while (($#)); do
      if [[ "$1" == "--cli-input-json" ]]; then
        payload="${2#file://}"
        shift 2
      else
        shift
      fi
    done
    jq -e '.CloudWatchOutputConfig.CloudWatchOutputEnabled == true and
      .CloudWatchOutputConfig.CloudWatchLogGroupName == "/emebel/staging/deploy" and
      (.Parameters.commands[0] | contains("list-objects-v2") and contains("emebel-backups-prod"))' "$payload" >/dev/null || {
      echo "Profile-switch test received an invalid SSM payload: $payload" >&2
      exit 2
    }
    printf '12345678-1234-1234-1234-123456789012\n'
    ;;
  "ssm get-command-invocation")
    mode="${STAGING_PROFILE_TEST_MODE:-success}"
    if [[ "$mode" == "command-failure" ]]; then
      printf '{"Status":"Failed","ResponseCode":1,"StandardOutputContent":"","StandardErrorContent":"verification failed"}\n'
    elif [[ "$mode" == "s3-access-allowed" ]]; then
      printf '{"Status":"Success","ResponseCode":0,"StandardOutputContent":"STAGING_RUNTIME_ROLE=verified\\n","StandardErrorContent":""}\n'
    else
      printf '{"Status":"Success","ResponseCode":0,"StandardOutputContent":"STAGING_RUNTIME_ROLE=verified\\nPRODUCTION_BACKUP_S3_ACCESS=denied\\n","StandardErrorContent":""}\n'
    fi
    ;;
  *)
    echo "Unexpected AWS CLI command in profile-switch test." >&2
    exit 2
    ;;
esac
AWS
chmod +x "$fake_bin/aws"

if ! command -v jq >/dev/null 2>&1; then
  cat > "$fake_bin/jq.py" <<'PY'
import json
import os
import sys

arguments = sys.argv[1:]
raw = "-r" in arguments
test = "-e" in arguments
if "-n" in arguments:
    values = {}
    for index, value in enumerate(arguments[:-1]):
        if value == "--arg":
            values[arguments[index + 1]] = arguments[index + 2]
    print(json.dumps({
        "InstanceIds": [values["instance"]],
        "DocumentName": "AWS-RunShellScript",
        "Parameters": {"commands": [values["command"]]},
        "CloudWatchOutputConfig": {
            "CloudWatchOutputEnabled": True,
            "CloudWatchLogGroupName": values["log_group"],
        },
        "TimeoutSeconds": 60,
        "Comment": "Verify dedicated staging instance profile and production S3 denial",
    }))
    sys.exit(0)
expression_index = next((i for i, value in enumerate(arguments) if value.startswith((".", "["))), None)
if expression_index is None:
    sys.exit(2)
expression = arguments[expression_index]
input_path = next((value for value in arguments[expression_index + 1:] if os.path.isfile(value)), None)
document = json.load(open(input_path, encoding="utf-8")) if input_path else json.load(sys.stdin)

if test:
    command = document["Parameters"]["commands"][0]
    valid = (
        document["CloudWatchOutputConfig"]["CloudWatchOutputEnabled"] is True
        and document["CloudWatchOutputConfig"]["CloudWatchLogGroupName"] == "/emebel/staging/deploy"
        and "list-objects-v2" in command
        and "emebel-backups-prod" in command
    )
    sys.exit(0 if valid else 1)

associations = document.get("IamInstanceProfileAssociations", [])
associated = [item for item in associations if item.get("State") == "associated"]
if expression.startswith("[.InstanceProfile.Roles"):
    value = len([role for role in document["InstanceProfile"]["Roles"] if role["RoleName"] == "emebel-staging-runtime"])
elif expression.startswith("[.IamInstanceProfileAssociations"):
    value = len(associated)
elif expression.startswith(".IamInstanceProfileAssociations"):
    item = associated[0]
    if ".AssociationId" in expression:
        value = item["AssociationId"]
    elif expression.endswith("| .State"):
        value = item["State"]
    elif "split(\"/\") | last" in expression:
        value = item["IamInstanceProfile"]["Arn"].split("/")[-1]
    else:
        value = item["IamInstanceProfile"]["Arn"]
elif expression.startswith(".InstanceProfile.Arn"):
    value = document["InstanceProfile"]["Arn"]
elif expression.startswith(".Status"):
    value = document.get("Status", "Unknown")
elif expression.startswith(".ResponseCode"):
    value = document.get("ResponseCode", -1)
elif expression.startswith(".StandardOutputContent"):
    value = document.get("StandardOutputContent", "")
else:
    sys.exit(2)

if raw and isinstance(value, str):
    print(value)
else:
    print(json.dumps(value))
PY
  cat > "$fake_bin/jq" <<'JQ'
#!/usr/bin/env bash
script_path="$(cygpath -w "${BASH_SOURCE[0]}.py")"
exec python "$script_path" "$@"
JQ
  chmod +x "$fake_bin/jq"
fi

run_case() {
  local mode="$1"
  local expected_result="$2"
  local expected_profile="$3"
  local output_file="$temporary_directory/$mode.out"
  local state_file="$temporary_directory/$mode.state"
  local confirm_value="true"
  if [[ "$mode" == "unconfirmed" ]]; then
    confirm_value="false"
  fi
  printf '%s' "arn:aws:iam::203376972075:instance-profile/emebel-backups-prod" > "$state_file"

  if PATH="$fake_bin:$PATH" \
    STAGING_PROFILE_TEST_STATE="$state_file" \
    STAGING_PROFILE_TEST_MODE="$mode" \
    STAGING_AWS_ACCOUNT_ID="203376972075" \
    STAGING_AWS_REGION="ap-southeast-2" \
    STAGING_EC2_INSTANCE_ID="i-032f85b01a837622e" \
    STAGING_RUNTIME_INSTANCE_PROFILE_NAME="emebel-staging-runtime" \
    STAGING_BACKUP_INSTANCE_PROFILE_NAME="emebel-backups-prod" \
    STAGING_DEPLOY_LOG_GROUP="/emebel/staging/deploy" \
    STAGING_PRODUCTION_BACKUP_BUCKET="emebel-backups-prod" \
    CONFIRM_STAGING_PROFILE_SWITCH="$confirm_value" \
    STAGING_PROFILE_WAIT_TIMEOUT_SECONDS="2" \
    STAGING_SSM_WAIT_TIMEOUT_SECONDS="2" \
    STAGING_COMMAND_WAIT_TIMEOUT_SECONDS="2" \
    STAGING_PROFILE_POLL_INTERVAL_SECONDS="1" \
    bash "$script_directory/switch-staging-instance-profile.sh" > "$output_file" 2>&1; then
    result="success"
  else
    result="failure"
  fi

  if [[ "$result" != "$expected_result" ]]; then
    cat "$output_file" >&2
    echo "Expected $mode to result in $expected_result, got $result." >&2
    exit 1
  fi
  if [[ "$(cat "$state_file")" != "$expected_profile" ]]; then
    cat "$output_file" >&2
    echo "Unexpected profile after $mode." >&2
    exit 1
  fi
}

previous_profile="arn:aws:iam::203376972075:instance-profile/emebel-backups-prod"
target_profile="arn:aws:iam::203376972075:instance-profile/emebel-staging-runtime"

run_case success success "$target_profile"
run_case command-failure failure "$previous_profile"
run_case s3-access-allowed failure "$previous_profile"
run_case offline-target failure "$previous_profile"
run_case replace-then-error failure "$previous_profile"
run_case unconfirmed failure "$previous_profile"

echo "Instance-profile switch simulations passed: success, SSM failure rollback, S3 access rollback, SSM-offline rollback, uncertain-replacement rollback, and confirmation gate."
