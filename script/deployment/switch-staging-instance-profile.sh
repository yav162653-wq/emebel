#!/usr/bin/env bash
set -euo pipefail

required_variables=(
  STAGING_AWS_ACCOUNT_ID
  STAGING_AWS_REGION
  STAGING_EC2_INSTANCE_ID
  STAGING_RUNTIME_INSTANCE_PROFILE_NAME
  STAGING_BACKUP_INSTANCE_PROFILE_NAME
  STAGING_DEPLOY_LOG_GROUP
  STAGING_PRODUCTION_BACKUP_BUCKET
  CONFIRM_STAGING_PROFILE_SWITCH
)

for name in "${required_variables[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    echo "::error::Required staging profile switch configuration is missing: $name." >&2
    exit 2
  fi
done

if [[ "$STAGING_AWS_ACCOUNT_ID" != "203376972075" ||
      "$STAGING_AWS_REGION" != "ap-southeast-2" ||
      "$STAGING_EC2_INSTANCE_ID" != "i-032f85b01a837622e" ||
      "$STAGING_BACKUP_INSTANCE_PROFILE_NAME" != "emebel-backups-prod" ||
      "$STAGING_DEPLOY_LOG_GROUP" != "/emebel/staging/deploy" ||
      ! "$STAGING_PRODUCTION_BACKUP_BUCKET" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ||
      "$CONFIRM_STAGING_PROFILE_SWITCH" != "true" ]]; then
  echo "::error::The profile switch is not explicitly confirmed or does not match the pinned staging target." >&2
  exit 2
fi

profile_wait_timeout="${STAGING_PROFILE_WAIT_TIMEOUT_SECONDS:-300}"
ssm_wait_timeout="${STAGING_SSM_WAIT_TIMEOUT_SECONDS:-600}"
command_wait_timeout="${STAGING_COMMAND_WAIT_TIMEOUT_SECONDS:-300}"
poll_interval="${STAGING_PROFILE_POLL_INTERVAL_SECONDS:-10}"
for timeout in "$profile_wait_timeout" "$ssm_wait_timeout" "$command_wait_timeout"; do
  if [[ ! "$timeout" =~ ^[1-9][0-9]*$ ]]; then
    echo "::error::Staging profile switch timeouts must be positive integers." >&2
    exit 2
  fi
done
if [[ ! "$poll_interval" =~ ^[1-9][0-9]*$ ]]; then
  echo "::error::STAGING_PROFILE_POLL_INTERVAL_SECONDS must be a positive integer." >&2
  exit 2
fi

caller_account="$(aws sts get-caller-identity --region "$STAGING_AWS_REGION" --query Account --output text)"
if [[ "$caller_account" != "$STAGING_AWS_ACCOUNT_ID" ]]; then
  echo "::error::AWS credentials are not for the pinned staging account." >&2
  exit 1
fi

instance_state="$(aws ec2 describe-instances \
  --region "$STAGING_AWS_REGION" \
  --instance-ids "$STAGING_EC2_INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].State.Name' \
  --output text)"
if [[ "$instance_state" != "running" ]]; then
  echo "::error::The staging EC2 instance must be running before changing its profile." >&2
  exit 1
fi

profile_json="$(aws iam get-instance-profile \
  --region "$STAGING_AWS_REGION" \
  --instance-profile-name "$STAGING_RUNTIME_INSTANCE_PROFILE_NAME" \
  --output json)"
runtime_role_count="$(jq -r '[.InstanceProfile.Roles[]? | select(.RoleName == "emebel-staging-runtime")] | length' <<< "$profile_json")"
if [[ "$runtime_role_count" != "1" ]]; then
  echo "::error::The target instance profile does not contain exactly the dedicated staging runtime role." >&2
  exit 1
fi

associations_json="$(aws ec2 describe-iam-instance-profile-associations \
  --region "$STAGING_AWS_REGION" \
  --filters "Name=instance-id,Values=$STAGING_EC2_INSTANCE_ID" \
  --output json)"
association_count="$(jq -r '[.IamInstanceProfileAssociations[]? | select(.State == "associated")] | length' <<< "$associations_json")"
if [[ "$association_count" != "1" ]]; then
  echo "::error::Expected exactly one associated instance profile on the staging host." >&2
  exit 1
fi

current_profile_name="$(jq -r '.IamInstanceProfileAssociations[] | select(.State == "associated") | .IamInstanceProfile.Arn | split("/") | last' <<< "$associations_json")"
current_profile_arn="$(jq -r '.IamInstanceProfileAssociations[] | select(.State == "associated") | .IamInstanceProfile.Arn' <<< "$associations_json")"
if [[ "$current_profile_name" != "$STAGING_BACKUP_INSTANCE_PROFILE_NAME" ]]; then
  echo "::error::The current EC2 profile differs from the expected rollback profile; refusing to overwrite unexpected state." >&2
  exit 1
fi

target_profile_arn="$(jq -r '.InstanceProfile.Arn' <<< "$profile_json")"
if [[ -z "$target_profile_arn" || "$target_profile_arn" == "null" ||
      "$target_profile_arn" == "$current_profile_arn" ]]; then
  echo "::error::The target instance profile ARN is missing or already attached." >&2
  exit 1
fi

temporary_directory="$(mktemp -d)"
trap 'rm -rf -- "$temporary_directory"' EXIT

get_association_id() {
  local response
  response="$(aws ec2 describe-iam-instance-profile-associations \
    --region "$STAGING_AWS_REGION" \
    --filters "Name=instance-id,Values=$STAGING_EC2_INSTANCE_ID" \
    --output json)" || return 1
  jq -r '.IamInstanceProfileAssociations[] | select(.State == "associated") | .AssociationId' <<< "$response"
}

wait_for_profile() {
  local expected_name="$1"
  local deadline=$((SECONDS + profile_wait_timeout))
  local response current_name current_state
  while (( SECONDS < deadline )); do
    response="$(aws ec2 describe-iam-instance-profile-associations \
      --region "$STAGING_AWS_REGION" \
      --filters "Name=instance-id,Values=$STAGING_EC2_INSTANCE_ID" \
      --output json)" || return 1
    current_state="$(jq -r '.IamInstanceProfileAssociations[]? | select(.State == "associated") | .State' <<< "$response" | head -n 1)"
    current_name="$(jq -r '.IamInstanceProfileAssociations[]? | select(.State == "associated") | .IamInstanceProfile.Arn | split("/") | last' <<< "$response" | head -n 1)"
    if [[ "$current_state" == "associated" && "$current_name" == "$expected_name" ]]; then
      return 0
    fi
    sleep "$poll_interval"
  done
  return 1
}

wait_for_any_associated_profile() {
  local deadline=$((SECONDS + profile_wait_timeout))
  local response association_id
  while (( SECONDS < deadline )); do
    response="$(aws ec2 describe-iam-instance-profile-associations \
      --region "$STAGING_AWS_REGION" \
      --filters "Name=instance-id,Values=$STAGING_EC2_INSTANCE_ID" \
      --output json)" || return 1
    association_id="$(jq -r '.IamInstanceProfileAssociations[]? | select(.State == "associated") | .AssociationId' <<< "$response" | head -n 1)"
    if [[ -n "$association_id" && "$association_id" != "null" ]]; then
      return 0
    fi
    sleep "$poll_interval"
  done
  return 1
}

get_associated_profile_arn() {
  local response
  response="$(aws ec2 describe-iam-instance-profile-associations \
    --region "$STAGING_AWS_REGION" \
    --filters "Name=instance-id,Values=$STAGING_EC2_INSTANCE_ID" \
    --output json)" || return 1
  jq -r '.IamInstanceProfileAssociations[] | select(.State == "associated") | .IamInstanceProfile.Arn' <<< "$response"
}

wait_for_ssm_online() {
  local deadline=$((SECONDS + ssm_wait_timeout))
  local ping_status
  while (( SECONDS < deadline )); do
    ping_status="$(aws ssm describe-instance-information \
      --region "$STAGING_AWS_REGION" \
      --filters "Key=InstanceIds,Values=$STAGING_EC2_INSTANCE_ID" \
      --query 'InstanceInformationList[0].PingStatus' \
      --output text 2>/dev/null || true)"
    if [[ "$ping_status" == "Online" ]]; then
      return 0
    fi
    sleep "$poll_interval"
  done
  return 1
}

replace_profile() {
  local profile_arn="$1"
  local association_id
  association_id="$(get_association_id)" || return 1
  if [[ -z "$association_id" || "$association_id" == "None" ]]; then
    return 1
  fi
  aws ec2 replace-iam-instance-profile-association \
    --region "$STAGING_AWS_REGION" \
    --association-id "$association_id" \
    --iam-instance-profile "Arn=$profile_arn" \
    --output json >/dev/null
}

rollback_to_previous_profile() {
  echo "::warning::Restoring the previous EC2 instance profile." >&2
  local observed_profile_arn
  if ! wait_for_any_associated_profile; then
    echo "::error::No stable instance profile association is available for automatic rollback." >&2
    return 1
  fi
  observed_profile_arn="$(get_associated_profile_arn)" || return 1
  if { [[ "$observed_profile_arn" == "$current_profile_arn" ]] ||
       replace_profile "$current_profile_arn"; } &&
      wait_for_profile "$current_profile_name" &&
      wait_for_ssm_online; then
    echo "STAGING_PROFILE_ROLLBACK=verified"
    return 0
  fi
  echo "::error::Automatic profile rollback or restored SSM verification failed; operator intervention is required." >&2
  return 1
}

verification_script="$(cat <<EOF
set -eu
caller_arn="\$(aws sts get-caller-identity --region '${STAGING_AWS_REGION}' --query Arn --output text)"
case "\$caller_arn" in
  arn:aws:sts::${STAGING_AWS_ACCOUNT_ID}:assumed-role/emebel-staging-runtime/*) ;;
  *) echo "Unexpected instance role identity." >&2; exit 1 ;;
esac
echo "STAGING_RUNTIME_ROLE=verified"
if s3_error="\$(aws s3api list-objects-v2 --region '${STAGING_AWS_REGION}' --bucket '${STAGING_PRODUCTION_BACKUP_BUCKET}' --max-keys 1 2>&1)"; then
  echo "Production backup bucket access unexpectedly succeeded." >&2
  exit 1
else
  case "\$s3_error" in
    *AccessDenied*|*"Access Denied"*) ;;
    *) echo "Production backup bucket denial was not confirmed." >&2; exit 1 ;;
  esac
fi
echo "PRODUCTION_BACKUP_S3_ACCESS=denied"
EOF
)"

run_remote_verification() {
  local payload="$temporary_directory/send-command.json"
  local invocation="$temporary_directory/invocation.json"
  local error_file="$temporary_directory/aws-error.txt"
  local command_id status response_code stdout deadline

  MSYS_NO_PATHCONV=1 jq -n \
    --arg instance "$STAGING_EC2_INSTANCE_ID" \
    --arg log_group "$STAGING_DEPLOY_LOG_GROUP" \
    --arg command "$verification_script" \
    '{
      InstanceIds: [$instance],
      DocumentName: "AWS-RunShellScript",
      Parameters: {commands: [$command]},
      CloudWatchOutputConfig: {
        CloudWatchOutputEnabled: true,
        CloudWatchLogGroupName: $log_group
      },
      TimeoutSeconds: 60,
      Comment: "Verify dedicated staging instance profile and production S3 denial"
    }' > "$payload" || return 1

  command_id="$(aws ssm send-command \
    --region "$STAGING_AWS_REGION" \
    --cli-input-json "file://$payload" \
    --query 'Command.CommandId' \
    --output text)" || return 1
  if [[ ! "$command_id" =~ ^[0-9a-f-]{36}$ ]]; then
    echo "::error::SSM did not return a valid command ID." >&2
    return 1
  fi

  deadline=$((SECONDS + command_wait_timeout))
  while (( SECONDS < deadline )); do
    if aws ssm get-command-invocation \
      --region "$STAGING_AWS_REGION" \
      --command-id "$command_id" \
      --instance-id "$STAGING_EC2_INSTANCE_ID" \
      --output json > "$invocation" 2> "$error_file"; then
      status="$(jq -r '.Status // "Unknown"' "$invocation")"
      case "$status" in
        Pending|InProgress|Delayed)
          sleep "$poll_interval"
          ;;
        Success)
          response_code="$(jq -r '.ResponseCode // -1' "$invocation")"
          stdout="$(jq -r '.StandardOutputContent // ""' "$invocation")"
          if [[ "$response_code" != "0" ||
                "$stdout" != *"STAGING_RUNTIME_ROLE=verified"* ||
                "$stdout" != *"PRODUCTION_BACKUP_S3_ACCESS=denied"* ]]; then
            echo "::error::SSM verification did not confirm the runtime identity and production S3 denial." >&2
            return 1
          fi
          echo "STAGING_RUNTIME_ROLE=verified"
          echo "PRODUCTION_BACKUP_S3_ACCESS=denied"
          return 0
          ;;
        *)
          echo "::error::SSM verification ended with status $status." >&2
          return 1
          ;;
      esac
    elif grep -q "InvocationDoesNotExist" "$error_file"; then
      sleep "$poll_interval"
    else
      echo "::error::Unable to retrieve the SSM verification result." >&2
      return 1
    fi
  done

  echo "::error::Timed out waiting for the staging SSM verification command." >&2
  return 1
}

echo "Replacing the staging EC2 profile; rollback target is the captured previous profile." >&2
if ! replace_profile "$target_profile_arn"; then
  echo "::error::Unable to request the staging profile replacement." >&2
  if ! rollback_to_previous_profile; then
    exit 1
  fi
  exit 1
fi

if ! wait_for_profile "$STAGING_RUNTIME_INSTANCE_PROFILE_NAME" ||
    ! wait_for_ssm_online ||
    ! run_remote_verification; then
  if ! rollback_to_previous_profile; then
    exit 1
  fi
  exit 1
fi

echo "STAGING_PROFILE_SWITCH=verified"
