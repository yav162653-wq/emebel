#!/usr/bin/env bash
set -Eeuo pipefail
set +x

pass() {
  printf 'PASS: %s\n' "$1"
}

fail() {
  printf 'FAIL: %s\nRESULT: FAIL\n' "$1" >&2
  exit 1
}

not_verified() {
  printf 'NOT VERIFIED: %s\nRESULT: NOT VERIFIED\n' "$1" >&2
  exit 1
}

expected_owner_uid=""
expected_owner_gid=""
owner_policy_confirmed=false
log_review_confirmed=false
app_env_review_confirmed=false
while (($#)); do
  case "$1" in
    --expected-owner-uid|--expected-owner-gid)
      [[ "$#" -ge 2 ]] || fail "An owner policy option requires a numeric value."
      [[ "$2" =~ ^[0-9]+$ ]] || fail "Owner policy values must be numeric."
      if [[ "$1" == "--expected-owner-uid" ]]; then
        [[ -z "$expected_owner_uid" ]] || fail "The expected owner UID was supplied more than once."
        expected_owner_uid="$2"
      else
        [[ -z "$expected_owner_gid" ]] || fail "The expected owner GID was supplied more than once."
        expected_owner_gid="$2"
      fi
      shift 2
      ;;
    --confirm-log-review)
      [[ "$log_review_confirmed" == false ]] || fail "The log-review attestation was supplied more than once."
      log_review_confirmed=true
      shift
      ;;
    --confirm-owner-policy)
      [[ "$owner_policy_confirmed" == false ]] || fail "The owner-policy attestation was supplied more than once."
      owner_policy_confirmed=true
      shift
      ;;
    --confirm-app-env-review)
      [[ "$app_env_review_confirmed" == false ]] || fail "The app-environment attestation was supplied more than once."
      app_env_review_confirmed=true
      shift
      ;;
    *)
      fail "Unsupported preflight option."
      ;;
  esac
done

[[ -n "$expected_owner_uid" && -n "$expected_owner_gid" ]] \
  || not_verified "Supply the approved secret owner UID and GID policy."
[[ "$owner_policy_confirmed" == true ]] \
  || not_verified "Confirm that the expected secret owner UID/GID policy was approved."

if [[ "$(uname -s)" != "Linux" ]]; then
  not_verified "This preflight must run on the production Linux Docker host."
fi

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
compose_env_file="${COMPOSE_ENV_FILE:-$project_root/.env.compose}"
if [[ "$compose_env_file" != /* ]]; then
  compose_env_file="$project_root/$compose_env_file"
fi

for required_command in docker jq stat realpath getfacl awk grep tail dirname basename; do
  command -v "$required_command" >/dev/null 2>&1 \
    || not_verified "Required inspection tool is unavailable: $required_command."
done

[[ -f "$compose_env_file" ]] || fail "The Compose environment file is missing."
[[ "$(basename -- "$compose_env_file")" != ".env" ]] \
  || fail "Use the dedicated .env.compose file; this preflight must not use .env."
[[ ! -L "$compose_env_file" ]] \
  || fail "Use a regular Compose environment file, not a symlink."
compose_env_file="$(realpath -e -- "$compose_env_file" 2>/dev/null)" \
  || fail "The Compose environment file path could not be resolved."
[[ "$(basename -- "$compose_env_file")" != ".env" ]] \
  || fail "The resolved Compose environment file must not be .env."
compose_version="$(docker compose version 2>/dev/null)" \
  || not_verified "Docker Compose is unavailable."
pass "Docker Compose detected: ${compose_version#Docker Compose version }."
grep -Fqx '/secrets/' "$project_root/.dockerignore" \
  || fail "The secrets directory is not excluded from the Docker build context."
if grep -Eq '^[[:space:]]*!' "$project_root/.dockerignore"; then
  fail "Docker ignore negation patterns prevent a reliable secret exclusion check."
fi
[[ ! -e "$project_root/Dockerfile.dockerignore" ]] \
  || fail "A Dockerfile-specific ignore file requires an explicit security review."

cd "$project_root"
compose_args=(
  --env-file "$compose_env_file"
  -f "$project_root/docker-compose.yml"
  -f "$project_root/docker-compose.bootstrap.yml"
  --profile migrate
  --profile bootstrap
)

if ! compose_config="$(docker compose "${compose_args[@]}" config --format json 2>/dev/null)"; then
  not_verified "Compose configuration could not be resolved; its output was suppressed."
fi

if ! secret_path="$(jq -er '.secrets.initial_admin_password.file | strings | select(length > 0)' \
  <<<"$compose_config" 2>/dev/null)"; then
  fail "Compose does not define the bootstrap secret as a file."
fi
if [[ "$secret_path" != /* ]]; then
  secret_path="$project_root/$secret_path"
fi

expected_secret_path="$project_root/secrets/initial_admin_password"
[[ "$secret_path" == "$expected_secret_path" ]] \
  || fail "The secret source is not the expected project secrets file."
[[ ! -L "$secret_path" ]] || fail "The secret file must not be a symlink."
[[ -f "$secret_path" ]] || fail "The secret source must be an existing regular file."

resolved_secret_path="$(realpath -e -- "$secret_path" 2>/dev/null)" \
  || fail "The secret file path could not be resolved."
[[ "$resolved_secret_path" == "$expected_secret_path" ]] \
  || fail "The secret path resolves through a symlink or unexpected location."

if ! jq -e --arg secret_path "$secret_path" --arg project_root "$project_root" '
  def keys_within($allowed): ((keys - $allowed) | length) == 0;
  ([.services | keys[]] | sort) == ["app", "bootstrap", "migrate", "postgres", "valkey"]
  and ((.configs // {}) | length == 0)
  and (.secrets | keys == ["initial_admin_password"])
  and .secrets.initial_admin_password.file == $secret_path
  and (
    [.services.bootstrap.secrets[]?
      | select(
          .source == "initial_admin_password"
          and .target == "/run/secrets/initial_admin_password"
          and (has("uid") | not)
          and (has("gid") | not)
          and (has("mode") | not)
        )]
    | length == 1
  )
  and .services.bootstrap.environment.INITIAL_ADMIN_PASSWORD_FILE
    == "/run/secrets/initial_admin_password"
  and (
    (.services.bootstrap | keys_within(
      ["build", "command", "depends_on", "entrypoint", "environment",
       "networks", "profiles", "restart", "secrets"]
    ))
  )
  and (
    (.services.bootstrap.build.context == $project_root)
    and (.services.bootstrap.build.target == "runtime")
    and ((.services.bootstrap.build | keys_within(["context", "target"])))
  )
  and (.services.bootstrap.command == ["node", "dist/bootstrap-initial-admin.cjs"])
  and (.services.bootstrap.entrypoint == null)
  and ((.services.bootstrap.networks | keys) == ["default"])
  and (
    (.services.bootstrap.environment | keys_within(
      ["NODE_ENV", "DATABASE_URL", "INITIAL_ADMIN_USERNAME", "INITIAL_ADMIN_NAME",
       "INITIAL_ADMIN_PASSWORD_FILE"]
    ))
  )
  and (
    (.services.app | keys_within(
      ["build", "command", "depends_on", "entrypoint", "environment",
       "healthcheck", "init", "networks", "ports", "read_only", "tmpfs",
       "cap_drop", "security_opt", "restart"]
    ))
  )
  and (.services.app.build.context == $project_root)
  and (.services.app.build.target == "runtime")
  and ((.services.app.build | keys_within(["context", "target"])))
  and (.services.app.command == null)
  and (.services.app.entrypoint == null)
  and ((.services.app.networks | keys) == ["default"])
  and (
    (.services.app.environment | type == "object")
    and (.services.app.environment | keys_within(
      ["NODE_ENV", "PORT", "DATABASE_URL", "SESSION_SECRET", "APP_ORIGIN",
       "SESSION_IDLE_TIMEOUT_SECONDS", "SESSION_ABSOLUTE_TIMEOUT_HOURS",
       "SESSION_MAX_CONCURRENT", "SESSION_TOUCH_INTERVAL_SECONDS",
       "FEATURE_OTP_LOGIN", "FEATURE_GOOGLE_LOGIN", "FEATURE_TELEGRAM_LOGIN",
       "RATE_LIMIT_STORE", "RATE_LIMIT_PREFIX", "VALKEY_URL",
       "METRICS_TOKEN", "LOG_LEVEL", "AUTH_EMAIL_FROM",
       "AUTH_MAGIC_LINK_TTL_MINUTES", "ACCOUNT_LINKING_POLICY",
       "AUTH_OTP_TTL_SECONDS", "AUTH_OTP_MAX_ATTEMPTS",
       "AUTH_OTP_DESTINATION_MAX_REQUESTS", "AUTH_OTP_DESTINATION_WINDOW_SECONDS",
       "AUTH_OTP_IP_MAX_REQUESTS", "AUTH_OTP_IP_WINDOW_SECONDS",
       "AUTH_LOGIN_RATE_LIMIT_MAX", "AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS",
       "AUTH_OTP_REQUEST_RATE_LIMIT_MAX", "AUTH_OTP_REQUEST_RATE_LIMIT_WINDOW_SECONDS",
       "AUTH_OTP_VERIFY_RATE_LIMIT_MAX", "AUTH_OTP_VERIFY_RATE_LIMIT_WINDOW_SECONDS",
       "AUTH_PASSWORD_RESET_RATE_LIMIT_MAX", "AUTH_PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS",
       "AUTH_OTP_DEV_CODE", "RESEND_API_KEY", "GOOGLE_CLIENT_ID",
       "GOOGLE_CLIENT_SECRET", "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET",
       "TELEGRAM_CLIENT_ID", "TELEGRAM_CLIENT_SECRET", "SHOPIFY_SHOP_DOMAIN",
       "SHOPIFY_STOREFRONT_ACCESS_TOKEN", "OTEL_SERVICE_NAME",
       "OTEL_EXPORTER_OTLP_ENDPOINT"]
    ))
  )
  and .services.app.environment.RATE_LIMIT_STORE == "valkey"
  and (
    (.services.app.environment.VALKEY_URL | type == "string")
    and (
      (.services.app.environment.VALKEY_URL | startswith("redis://"))
      or (.services.app.environment.VALKEY_URL | startswith("rediss://"))
    )
  )
  and ((.services.app.environment.AUTH_OTP_DEV_CODE // "") == "")
  and (
    [.services | to_entries[]
      | select(.key != "bootstrap")
      | .value.secrets[]?]
    | length == 0
  )
  and (
    [.services | to_entries[]
      | select(.key != "bootstrap")
      | select(
          (.value | has("env_file"))
          or (.value | has("configs"))
          or (.value | has("volumes_from"))
        )]
    | length == 0
  )
  and (
    [.services | to_entries[]
      | select(.key != "bootstrap")
      | .value.volumes[]?
      | .source?
      | select(
          type == "string"
          and (
            . == $secret_path
            or startswith($project_root + "/secrets/")
          )
        )]
    | length == 0
  )
' <<<"$compose_config" >/dev/null 2>&1; then
  fail "Resolved Compose violates the bootstrap/app service allowlist or secret isolation policy."
fi
pass "Resolved Compose service allowlists and bootstrap-only file-secret attachment verified."
pass "Build context excludes the secret directory; file-secret uid/gid/mode overrides are absent."

[[ -f "$secret_path" && ! -L "$secret_path" ]] \
  || fail "The secret file changed or is no longer a regular non-symlink file."
metadata="$(stat -c '%u %g %a' -- "$secret_path" 2>/dev/null)" \
  || not_verified "Linux file ownership and mode could not be inspected."
read -r owner_uid owner_gid file_mode <<<"$metadata"
[[ "$owner_uid" == "$expected_owner_uid" && "$owner_gid" == "$expected_owner_gid" ]] \
  || fail "Secret file owner/group does not match the explicitly approved UID/GID policy."
[[ "$file_mode" =~ ^[0-7]{3,4}$ ]] || not_verified "The secret file mode could not be parsed."
mode_value=$((8#$file_mode))
if (( (mode_value & 0777) != 0400 || (mode_value & 07000) != 0 )); then
  fail "Secret file mode must be exactly owner-read-only (0400)."
fi
secret_file_identity="$(stat -c '%d:%i' -- "$secret_path" 2>/dev/null)" \
  || not_verified "Secret file identity could not be recorded."

check_acl() {
  local acl_text="$1"
  local acl_type="$2"
  if ! awk -F: -v acl_type="$acl_type" '
    $1 == "user" && $2 == "" {
      owner = 1
      if (acl_type == "file" && ($3 !~ /r/ || $3 ~ /x/)) bad = 1
      if (acl_type == "directory" && $3 !~ /x/) bad = 1
    }
    $1 == "group" && $2 == "" {
      group = 1
      if (acl_type == "file" && $3 != "---") bad = 1
    }
    $1 == "other" && $2 == "" {
      other = 1
      if (acl_type == "file" && $3 != "---") bad = 1
    }
    $1 == "mask" || $1 == "default" { bad = 1 }
    ($1 == "user" && $2 != "") || ($1 == "group" && $2 != "") { bad = 1 }
    END { if (bad || !owner || !group || !other) exit 1 }
  ' <<<"$acl_text"; then
    return 1
  fi
}

file_acl="$(getfacl -cp -- "$secret_path" 2>/dev/null)" \
  || not_verified "POSIX ACL data for the secret file is unavailable."
check_acl "$file_acl" file \
  || fail "Secret file ACL must allow owner read only and contain no named/default ACL grants."

secret_dir="$project_root/secrets"
[[ -d "$secret_dir" && ! -L "$secret_dir" ]] \
  || fail "The secret directory must be a real directory, not a symlink."
directory="$secret_dir"
while :; do
  [[ -d "$directory" && ! -L "$directory" ]] \
    || fail "A parent path component is missing or is a symlink."
  directory_metadata="$(stat -c '%u %g %a' -- "$directory" 2>/dev/null)" \
    || not_verified "Parent directory ownership and mode could not be inspected."
  read -r directory_uid directory_gid directory_mode <<<"$directory_metadata"
  [[ "$directory_uid" == 0 || "$directory_uid" == "$expected_owner_uid" ]] \
    || fail "A parent directory owner is outside the root/approved-owner policy."
  [[ "$directory_gid" == 0 || "$directory_gid" == "$expected_owner_gid" ]] \
    || fail "A parent directory group is outside the root/approved-group policy."
  [[ "$directory_mode" =~ ^[0-7]{3,4}$ ]] \
    || not_verified "Parent directory mode could not be parsed."
  directory_mode_value=$((8#$directory_mode))
  (( (directory_mode_value & 0022) == 0 && (directory_mode_value & 07000) == 0 )) \
    || fail "Parent directories must not have group/other write or special permission bits."
  directory_acl="$(getfacl -cp -- "$directory" 2>/dev/null)" \
    || not_verified "POSIX ACL data for a parent directory is unavailable."
  check_acl "$directory_acl" directory \
    || fail "Parent directory ACL contains named/default grants or lacks required base entries."
  if [[ "$directory" == "/" ]]; then
    break
  fi
  directory="$(dirname -- "$directory")"
done
pass "Secret owner/group policy, file ACL, every parent directory, and default ACL policy verified."

bootstrap_probe='const fs=require("node:fs");const p="/run/secrets/initial_admin_password";const uid=process.getuid();const gid=process.getgid();const account=fs.readFileSync("/etc/passwd","utf8").split("\n").map(x=>x.split(":")).find(x=>x[0]==="node");if(!account||Number(account[2])!==uid||Number(account[3])!==gid||uid===0){console.log("PREFLIGHT_BOOTSTRAP_USER_MISMATCH");process.exit(21)}try{fs.accessSync(p,fs.constants.R_OK)}catch{console.log("PREFLIGHT_BOOTSTRAP_READ_DENIED");process.exit(22)}console.log(`PREFLIGHT_BOOTSTRAP_READ_OK uid=${uid} gid=${gid}`)'
if ! bootstrap_output="$(docker compose "${compose_args[@]}" run --rm --no-deps --pull never \
  --env DATABASE_URL= --env MIGRATION_DATABASE_URL= --env POSTGRES_ADMIN_PASSWORD= \
  --env EMEBEL_MIGRATOR_PASSWORD= --env INITIAL_ADMIN_USERNAME= --env INITIAL_ADMIN_NAME= \
  --env INITIAL_ADMIN_PASSWORD_FILE= --entrypoint node bootstrap -e "$bootstrap_probe" 2>/dev/null)"; then
  if grep -Fq 'PREFLIGHT_BOOTSTRAP_READ_DENIED' <<<"$bootstrap_output"; then
    fail "The actual bootstrap container user cannot read the mounted secret."
  fi
  if grep -Fq 'PREFLIGHT_BOOTSTRAP_USER_MISMATCH' <<<"$bootstrap_output"; then
    fail "The bootstrap process is not running as the image's non-root node user."
  fi
  not_verified "The bootstrap read probe could not complete; no build or image pull was attempted."
fi
bootstrap_result="$(grep -E '^PREFLIGHT_BOOTSTRAP_READ_OK uid=[0-9]+ gid=[0-9]+$' \
  <<<"$bootstrap_output" | tail -n 1 || true)"
[[ -n "$bootstrap_result" ]] \
  || not_verified "The bootstrap container did not confirm secret readability."
pass "Bootstrap container user and secret read access verified: ${bootstrap_result#PREFLIGHT_BOOTSTRAP_READ_OK }."

app_probe='const fs=require("node:fs");const p="/run/secrets/initial_admin_password";if(fs.existsSync(p)){console.log("PREFLIGHT_APP_SECRET_PRESENT");process.exit(23)}if(Object.keys(process.env).some(k=>/^INITIAL_ADMIN_/i.test(k))){console.log("PREFLIGHT_APP_SECRET_ENV_PRESENT");process.exit(24)}let mounts;try{mounts=fs.readFileSync("/proc/self/mountinfo","utf8")}catch{console.log("PREFLIGHT_APP_MOUNTINFO_UNAVAILABLE");process.exit(25)}if(mounts.split("\n").some(line=>{const p=line.split(" ")[4];return p==="/run/secrets"||p.startsWith("/run/secrets/")})){console.log("PREFLIGHT_APP_SECRET_MOUNT_PRESENT");process.exit(26)}console.log("PREFLIGHT_APP_SECRET_ABSENT")'
if ! app_output="$(docker compose "${compose_args[@]}" run --rm --no-deps --pull never \
  --env DATABASE_URL= --entrypoint node app -e "$app_probe" 2>/dev/null)"; then
  if grep -Fq 'PREFLIGHT_APP_SECRET_PRESENT' <<<"$app_output"; then
    fail "The app container can see the bootstrap secret path."
  fi
  if grep -Fq 'PREFLIGHT_APP_SECRET_ENV_PRESENT' <<<"$app_output"; then
    fail "The app container has a bootstrap identity or secret environment variable."
  fi
  if grep -Fq 'PREFLIGHT_APP_SECRET_MOUNT_PRESENT' <<<"$app_output"; then
    fail "The app container has a mount under /run/secrets."
  fi
  not_verified "The app container isolation probe could not complete; no build or image pull was attempted."
fi
[[ "$app_output" == *"PREFLIGHT_APP_SECRET_ABSENT"* ]] \
  || not_verified "The app container did not confirm secret isolation."
pass "App container has no bootstrap secret path, bootstrap environment variable, or /run/secrets mount."

[[ -f "$secret_path" && ! -L "$secret_path" ]] \
  || fail "The secret file changed or is no longer a regular non-symlink file."
final_secret_identity="$(stat -c '%d:%i' -- "$secret_path" 2>/dev/null)" \
  || not_verified "Secret file identity could not be rechecked."
[[ "$final_secret_identity" == "$secret_file_identity" ]] \
  || fail "The secret file changed during preflight."

if [[ "$log_review_confirmed" != true ]]; then
  not_verified "Review same-revision bootstrap logging tests and code, then rerun with --confirm-log-review."
fi
if [[ "$app_env_review_confirmed" != true ]]; then
  not_verified "Review the resolved app environment without exposing values, then rerun with --confirm-app-env-review."
fi
printf 'PASS: Secret value was not read, hashed, or printed by the preflight.\n'
printf 'RESULT: PASS\n'
