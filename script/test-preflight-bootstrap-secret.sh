#!/usr/bin/env bash
set -Eeuo pipefail
set +x

source_preflight="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)/preflight-bootstrap-secret.sh"
real_docker="$(command -v docker || true)"
test_root="$(mktemp -d "${HOME:?}/preflight-secret-test.XXXXXX")"
case "$test_root" in
  "$HOME"/preflight-secret-test.*) ;;
  *) printf 'Refusing unexpected test directory.\n' >&2; exit 1 ;;
esac
trap 'rm -rf -- "$test_root"' EXIT

fake_bin="$test_root/fake-bin"
no_acl_bin="$test_root/no-acl-bin"
mkdir -p "$fake_bin" "$no_acl_bin"

cat >"$fake_bin/docker" <<'DOCKER'
#!/usr/bin/env bash
set -Eeuo pipefail
[[ "${1:-}" == "compose" ]] || exit 70
shift
if [[ "${1:-}" == "version" ]]; then
  printf 'Docker Compose version v2.fixture\n'
  exit 0
fi
if [[ " $* " == *" config --format json "* ]]; then
  if [[ "${FAKE_COMPOSE_MODE:-}" == "invalid" ]]; then
    printf 'FAKE-SECRET-SENTINEL invalid config diagnostic\n' >&2
    exit 1
  fi
  cat "$FAKE_COMPOSE_JSON"
  exit 0
fi
if [[ " $* " == *" bootstrap -e "* ]]; then
  if [[ "${FAKE_BOOTSTRAP_MODE:-}" == "read-failure" ]]; then
    printf 'PREFLIGHT_BOOTSTRAP_READ_DENIED\n'
    exit 22
  fi
  printf 'PREFLIGHT_BOOTSTRAP_READ_OK uid=1000 gid=1000\n'
  exit 0
fi
if [[ " $* " == *" app -e "* ]]; then
  if [[ "${FAKE_APP_MODE:-}" == "secret-present" ]]; then
    printf 'PREFLIGHT_APP_SECRET_PRESENT\n'
    exit 23
  fi
  printf 'PREFLIGHT_APP_SECRET_ABSENT\n'
  exit 0
fi
exit 71
DOCKER

cat >"$fake_bin/jq" <<'JQ'
#!/usr/bin/env python3
import json
import sys

args = sys.argv[1:]
try:
    config = json.load(sys.stdin)
except Exception:
    sys.exit(2)

if "-er" in args:
    secret = config.get("secrets", {}).get("initial_admin_password", {})
    value = secret.get("file")
    if not isinstance(value, str) or not value:
        sys.exit(1)
    print(value)
    sys.exit(0)

allowed_app = {
    "build", "command", "depends_on", "entrypoint", "environment",
    "healthcheck", "init", "networks", "ports", "read_only", "tmpfs",
    "cap_drop", "security_opt", "restart",
}
allowed_app_env = {
    "NODE_ENV", "PORT", "DATABASE_URL", "SESSION_SECRET", "APP_ORIGIN",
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
    "OTEL_EXPORTER_OTLP_ENDPOINT",
}
allowed_bootstrap = {
    "build", "command", "depends_on", "entrypoint", "environment", "networks",
    "profiles", "restart", "secrets",
}
allowed_bootstrap_env = {
    "NODE_ENV", "DATABASE_URL", "INITIAL_ADMIN_USERNAME", "INITIAL_ADMIN_NAME",
    "INITIAL_ADMIN_PASSWORD_FILE",
}
services = config.get("services", {})
app = services.get("app", {})
bootstrap = services.get("bootstrap", {})
app_build = app.get("build", {})
bootstrap_build = bootstrap.get("build", {})
secret = config.get("secrets", {}).get("initial_admin_password", {})
bootstrap_secrets = bootstrap.get("secrets", [])
expected_path = next(
    (args[i + 2] for i, arg in enumerate(args[:-2])
     if arg == "--arg" and args[i + 1] == "secret_path"),
    None,
)
project_root = next(
    (args[i + 2] for i, arg in enumerate(args[:-2])
     if arg == "--arg" and args[i + 1] == "project_root"),
    None,
)
valid = (
    set(services) == {"app", "bootstrap", "migrate", "postgres", "valkey"}
    and not config.get("configs")
    and set(config.get("secrets", {})) == {"initial_admin_password"}
    and secret.get("file") == expected_path
    and app.get("build", {}).get("context") == project_root
    and app_build.get("target") == "runtime"
    and set(app_build) <= {"context", "target"}
    and set(app) <= allowed_app
    and isinstance(app.get("environment"), dict)
    and set(app["environment"]) <= allowed_app_env
    and app["environment"].get("RATE_LIMIT_STORE") == "valkey"
    and app["environment"].get("VALKEY_URL", "").startswith(("redis://", "rediss://"))
    and app["environment"].get("AUTH_OTP_DEV_CODE", "") == ""
    and bootstrap.get("build", {}).get("context") == project_root
    and bootstrap_build.get("target") == "runtime"
    and set(bootstrap_build) <= {"context", "target"}
    and bootstrap.get("command") == ["node", "dist/bootstrap-initial-admin.cjs"]
    and bootstrap.get("entrypoint") is None
    and set(bootstrap.get("networks", {})) == {"default"}
    and set(bootstrap) <= allowed_bootstrap
    and set(bootstrap.get("environment", {})) <= allowed_bootstrap_env
    and bootstrap.get("environment", {}).get("INITIAL_ADMIN_PASSWORD_FILE")
        == "/run/secrets/initial_admin_password"
    and len(bootstrap_secrets) == 1
    and bootstrap_secrets[0].get("source") == "initial_admin_password"
    and bootstrap_secrets[0].get("target")
        == "/run/secrets/initial_admin_password"
    and not ({"uid", "gid", "mode"} & set(bootstrap_secrets[0]))
    and all(
        not service.get("secrets")
        for name, service in services.items()
        if name != "bootstrap"
    )
    and all(
        not any(key in service for key in ("env_file", "configs", "volumes_from"))
        for name, service in services.items()
        if name != "bootstrap"
    )
    and all(
        not (
            volume.get("source") == expected_path
            or volume.get("source", "").startswith(
                project_root + "/secrets/"
            )
        )
        for name, service in services.items()
        if name != "bootstrap"
        for volume in service.get("volumes", [])
    )
)
sys.exit(0 if valid else 1)
JQ

cat >"$fake_bin/getfacl" <<'GETFACL'
#!/usr/bin/env bash
set -Eeuo pipefail
target="${!#}"
if [[ -f "$target" ]]; then
  printf 'user::r--\ngroup::---\nother::---\n'
  if [[ "${FAKE_ACL_MODE:-}" == "named-file" ]]; then
    printf 'user:untrusted:r--\n'
  fi
  exit 0
fi
printf 'user::rwx\ngroup::r-x\nother::r-x\n'
case "${FAKE_ACL_MODE:-}" in
  named-directory) printf 'user:untrusted:rwx\n' ;;
  default-directory)
    printf 'default:user::rwx\ndefault:group::r-x\ndefault:other::r-x\n'
    ;;
esac
GETFACL
chmod 700 "$fake_bin/docker" "$fake_bin/jq" "$fake_bin/getfacl"

for command_name in bash env python3 stat realpath awk grep tail dirname basename uname cat; do
  command_path="$(command -v "$command_name")"
  ln -s "$command_path" "$no_acl_bin/$command_name"
done
ln -s "$fake_bin/docker" "$no_acl_bin/docker"
ln -s "$fake_bin/jq" "$no_acl_bin/jq"

fixture_number=0
fixture_project=""
fixture_json=""
fixture_env=""
fixture_secret=""
expected_uid=""
expected_gid=""

new_fixture() {
  fixture_number=$((fixture_number + 1))
  FAKE_ACL_MODE=""
  FAKE_BOOTSTRAP_MODE=""
  FAKE_APP_MODE=""
  FAKE_COMPOSE_MODE=""
  fixture_project="$test_root/project-$fixture_number"
  mkdir -p "$fixture_project/script" "$fixture_project/secrets"
  cp "$source_preflight" "$fixture_project/script/preflight-bootstrap-secret.sh"
  printf '/secrets/\n' >"$fixture_project/.dockerignore"
  fixture_secret="$fixture_project/secrets/initial_admin_password"
  printf 'FAKE-SECRET-SENTINEL\n' >"$fixture_secret"
  chmod 400 "$fixture_secret"
  expected_uid="$(stat -c '%u' "$fixture_secret")"
  expected_gid="$(stat -c '%g' "$fixture_secret")"
  fixture_env="$fixture_project/.env.compose"
  fixture_json="$fixture_project/compose.json"
  cat >"$fixture_env" <<ENV
POSTGRES_ADMIN_PASSWORD=fake-only
EMEBEL_APP_PASSWORD=fake-only
EMEBEL_MIGRATOR_PASSWORD=fake-only
POSTGRES_DB=emebel_test
VALKEY_PASSWORD=fake-only
RATE_LIMIT_PREFIX=preflight-fixture
SESSION_SECRET=fake-only
APP_ORIGIN=https://example.invalid
METRICS_TOKEN=fake-only
INITIAL_ADMIN_USERNAME=fake-owner
INITIAL_ADMIN_NAME=Fake Owner
INITIAL_ADMIN_PASSWORD_SOURCE=$fixture_secret
ENV
  cat >"$fixture_project/docker-compose.yml" <<'COMPOSE'
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: ${POSTGRES_ADMIN_PASSWORD:?required}
  valkey:
    image: valkey/valkey:8-alpine
  app:
    build:
      context: .
      target: runtime
    environment:
      NODE_ENV: production
      PORT: 5000
      DATABASE_URL: postgresql://emebel_app:${EMEBEL_APP_PASSWORD:?required}@postgres:5432/${POSTGRES_DB:-emebel}
      SESSION_SECRET: ${SESSION_SECRET:?required}
      SESSION_IDLE_TIMEOUT_SECONDS: "1800"
      SESSION_ABSOLUTE_TIMEOUT_HOURS: "12"
      SESSION_MAX_CONCURRENT: "5"
      SESSION_TOUCH_INTERVAL_SECONDS: "60"
      FEATURE_OTP_LOGIN: "false"
      FEATURE_GOOGLE_LOGIN: "false"
      FEATURE_TELEGRAM_LOGIN: "false"
      RATE_LIMIT_STORE: valkey
      RATE_LIMIT_PREFIX: ${RATE_LIMIT_PREFIX:?required}
      VALKEY_URL: redis://default:${VALKEY_PASSWORD:?required}@valkey:6379
      APP_ORIGIN: ${APP_ORIGIN:?required}
      METRICS_TOKEN: ${METRICS_TOKEN:?required}
      LOG_LEVEL: info
      AUTH_EMAIL_FROM: ""
      AUTH_MAGIC_LINK_TTL_MINUTES: 15
      ACCOUNT_LINKING_POLICY: manual
      AUTH_OTP_TTL_SECONDS: 300
      AUTH_OTP_MAX_ATTEMPTS: 5
      AUTH_OTP_DESTINATION_MAX_REQUESTS: 3
      AUTH_OTP_DESTINATION_WINDOW_SECONDS: 900
      AUTH_OTP_IP_MAX_REQUESTS: 10
      AUTH_OTP_IP_WINDOW_SECONDS: 3600
      AUTH_LOGIN_RATE_LIMIT_MAX: 10
      AUTH_LOGIN_RATE_LIMIT_WINDOW_SECONDS: 900
      AUTH_OTP_REQUEST_RATE_LIMIT_MAX: 5
      AUTH_OTP_REQUEST_RATE_LIMIT_WINDOW_SECONDS: 900
      AUTH_OTP_VERIFY_RATE_LIMIT_MAX: 10
      AUTH_OTP_VERIFY_RATE_LIMIT_WINDOW_SECONDS: 900
      AUTH_PASSWORD_RESET_RATE_LIMIT_MAX: 5
      AUTH_PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS: 900
      AUTH_OTP_DEV_CODE: ""
      RESEND_API_KEY: ""
      GOOGLE_CLIENT_ID: ""
      GOOGLE_CLIENT_SECRET: ""
      GITHUB_CLIENT_ID: ""
      GITHUB_CLIENT_SECRET: ""
      TELEGRAM_CLIENT_ID: ""
      TELEGRAM_CLIENT_SECRET: ""
      SHOPIFY_SHOP_DOMAIN: ""
      SHOPIFY_STOREFRONT_ACCESS_TOKEN: ""
      OTEL_SERVICE_NAME: emebel
      OTEL_EXPORTER_OTLP_ENDPOINT: ""
    depends_on:
      postgres:
        condition: service_healthy
    ports:
      - "127.0.0.1:5000:5000"
    healthcheck:
      test: ["CMD", "node"]
    init: true
    read_only: true
    tmpfs:
      - /tmp:rw,noexec,nosuid,size=64m
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true
    restart: unless-stopped
  migrate:
    profiles: ["migrate"]
    build:
      context: .
      target: migrate
    depends_on:
      postgres:
        condition: service_healthy
  bootstrap:
    profiles: ["bootstrap"]
    build:
      context: .
      target: runtime
    command: ["node", "dist/bootstrap-initial-admin.cjs"]
    environment:
      NODE_ENV: production
      DATABASE_URL: postgresql://emebel_app:${EMEBEL_APP_PASSWORD:?required}@postgres:5432/${POSTGRES_DB:-emebel}
      INITIAL_ADMIN_USERNAME: ${INITIAL_ADMIN_USERNAME:?required}
      INITIAL_ADMIN_NAME: ${INITIAL_ADMIN_NAME:?required}
      INITIAL_ADMIN_PASSWORD_FILE: /run/secrets/initial_admin_password
    depends_on:
      postgres:
        condition: service_healthy
      migrate:
        condition: service_completed_successfully
    secrets:
      - initial_admin_password
    restart: "no"
secrets:
  initial_admin_password:
    file: ${INITIAL_ADMIN_PASSWORD_SOURCE:?required}
COMPOSE
  : >"$fixture_project/docker-compose.bootstrap.yml"
  python3 - "$fixture_project" "$fixture_json" <<'PY'
import json
import sys

root, output = sys.argv[1:]
app_environment = {
    "NODE_ENV": "production",
    "PORT": "5000",
    "DATABASE_URL": "postgresql://fake",
    "SESSION_SECRET": "not-a-real-secret",
    "SESSION_IDLE_TIMEOUT_SECONDS": "1800",
    "SESSION_ABSOLUTE_TIMEOUT_HOURS": "12",
    "SESSION_MAX_CONCURRENT": "5",
    "SESSION_TOUCH_INTERVAL_SECONDS": "60",
    "FEATURE_OTP_LOGIN": "false",
    "FEATURE_GOOGLE_LOGIN": "false",
    "FEATURE_TELEGRAM_LOGIN": "false",
    "RATE_LIMIT_STORE": "valkey",
    "RATE_LIMIT_PREFIX": "preflight-fixture",
    "VALKEY_URL": "redis://default:fake-only@valkey:6379",
    "APP_ORIGIN": "https://example.invalid",
    "METRICS_TOKEN": "fake",
    "LOG_LEVEL": "info",
    "AUTH_OTP_DEV_CODE": "",
}
model = {
    "secrets": {
        "initial_admin_password": {
            "file": f"{root}/secrets/initial_admin_password",
        },
    },
    "services": {
        "postgres": {},
        "valkey": {},
        "migrate": {},
        "bootstrap": {
            "profiles": ["bootstrap"],
            "build": {"context": root, "target": "runtime"},
            "command": ["node", "dist/bootstrap-initial-admin.cjs"],
            "depends_on": {},
            "environment": {
                "NODE_ENV": "production",
                "DATABASE_URL": "postgresql://fake",
                "INITIAL_ADMIN_USERNAME": "fake-owner",
                "INITIAL_ADMIN_NAME": "Fake Owner",
                "INITIAL_ADMIN_PASSWORD_FILE": "/run/secrets/initial_admin_password",
            },
            "secrets": [{
                "source": "initial_admin_password",
                "target": "/run/secrets/initial_admin_password",
            }],
            "networks": {"default": {}},
            "restart": "no",
        },
        "app": {
            "build": {"context": root, "target": "runtime"},
            "depends_on": {},
            "environment": app_environment,
            "healthcheck": {"test": ["CMD", "node"]},
            "networks": {"default": {}},
            "init": True,
            "ports": ["127.0.0.1:5000:5000"],
            "read_only": True,
            "tmpfs": ["/tmp"],
            "cap_drop": ["ALL"],
            "security_opt": ["no-new-privileges:true"],
            "restart": "unless-stopped",
        },
    },
}
with open(output, "w", encoding="utf-8") as file:
    json.dump(model, file)
PY
}

run_case() {
  local name="$1"
  local expected_status="$2"
  local path_mode="${3:-normal}"
  local policy_mode="${4:-approved}"
  local attestation_mode="${5:-complete}"
  local output
  local exit_code
  local run_path="$fake_bin:$PATH"
  local options=()
  if [[ "$policy_mode" != "missing-policy" ]]; then
    options+=(--expected-owner-uid "$expected_uid" --expected-owner-gid "$expected_gid")
  fi
  if [[ "$policy_mode" != "missing-owner-attestation" ]]; then
    options+=(--confirm-owner-policy)
  fi
  if [[ "$attestation_mode" != "missing-app-env" ]]; then
    options+=(--confirm-app-env-review)
  fi
  if [[ "$path_mode" == "no-acl" ]]; then
    run_path="$no_acl_bin"
  elif [[ "$path_mode" == "no-docker" ]]; then
    local no_docker_bin="$test_root/no-docker-bin-$fixture_number"
    mkdir -p "$no_docker_bin"
    for command_name in bash env python3 stat realpath awk grep tail dirname basename uname cat; do
      ln -s "$(command -v "$command_name")" "$no_docker_bin/$command_name"
    done
    ln -s "$fake_bin/jq" "$no_docker_bin/jq"
    ln -s "$fake_bin/getfacl" "$no_docker_bin/getfacl"
    run_path="$no_docker_bin"
  fi
  if output="$(PATH="$run_path" \
      COMPOSE_ENV_FILE="$fixture_env" \
      FAKE_COMPOSE_JSON="$fixture_json" \
      bash "$fixture_project/script/preflight-bootstrap-secret.sh" \
      "${options[@]}" \
      --confirm-log-review \
      2>&1)"; then
    exit_code=0
  else
    exit_code=$?
  fi
  if grep -Fq 'FAKE-SECRET-SENTINEL' <<<"$output"; then
    printf 'FAIL: %s printed the fake secret sentinel.\n' "$name" >&2
    exit 1
  fi
  case "$expected_status" in
    PASS)
      [[ "$exit_code" -eq 0 && "$output" == *"RESULT: PASS"* ]] \
        || { printf 'FAIL: %s expected PASS; got:\n%s\n' "$name" "$output" >&2; exit 1; }
      ;;
    FAIL)
      [[ "$exit_code" -ne 0 && "$output" == *"RESULT: FAIL"* ]] \
        || { printf 'FAIL: %s expected FAIL; got:\n%s\n' "$name" "$output" >&2; exit 1; }
      ;;
    NOT_VERIFIED)
      [[ "$exit_code" -ne 0 && "$output" == *"RESULT: NOT VERIFIED"* ]] \
        || { printf 'FAIL: %s expected NOT VERIFIED; got:\n%s\n' "$name" "$output" >&2; exit 1; }
      ;;
  esac
  printf 'PASS: %s\n' "$name"
}

add_app_property() {
  python3 - "$fixture_json" "$1" <<'PY'
import json
import sys

path, key = sys.argv[1:]
with open(path, encoding="utf-8") as file:
    model = json.load(file)
model["services"]["app"][key] = ["fixture-only"]
with open(path, "w", encoding="utf-8") as file:
    json.dump(model, file)
PY
}

add_app_environment_key() {
  python3 - "$fixture_json" <<'PY'
import json
import sys

path = sys.argv[1]
with open(path, encoding="utf-8") as file:
    model = json.load(file)
model["services"]["app"]["environment"]["INITIAL_ADMIN_PASSWORD"] = "fixture-only"
with open(path, "w", encoding="utf-8") as file:
    json.dump(model, file)
PY
}

set_app_environment_value() {
  python3 - "$fixture_json" "$1" "$2" <<'PY'
import json
import sys

path, key, value = sys.argv[1:]
with open(path, encoding="utf-8") as file:
    model = json.load(file)
model["services"]["app"]["environment"][key] = value
with open(path, "w", encoding="utf-8") as file:
    json.dump(model, file)
PY
}

add_other_service_secret_volume() {
  python3 - "$fixture_json" "$fixture_secret" <<'PY'
import json
import sys

path, secret_path = sys.argv[1:]
with open(path, encoding="utf-8") as file:
    model = json.load(file)
model["services"]["postgres"]["volumes"] = [{
    "source": secret_path,
    "target": "/run/secret-copy",
    "type": "bind",
}]
with open(path, "w", encoding="utf-8") as file:
    json.dump(model, file)
PY
}

add_unexpected_service() {
  python3 - "$fixture_json" <<'PY'
import json
import sys

path = sys.argv[1]
with open(path, encoding="utf-8") as file:
    model = json.load(file)
model["services"]["unexpected"] = {"image": "fixture-only"}
with open(path, "w", encoding="utf-8") as file:
    json.dump(model, file)
PY
}

check_real_compose_fixture() {
  if [[ -z "$real_docker" ]]; then
    printf 'FAIL: Docker CLI is required for the isolated Compose model check.\n' >&2
    exit 1
  fi
  local stderr_file="$fixture_project/compose.stderr"
  if ! env -i PATH="$PATH" HOME="$fixture_project" \
      "$real_docker" compose \
      --env-file "$fixture_env" \
      -f "$fixture_project/docker-compose.yml" \
      -f "$fixture_project/docker-compose.bootstrap.yml" \
      --profile migrate --profile bootstrap \
      config --format json \
      >"$fixture_project/real-compose.json" 2>"$stderr_file"; then
    printf 'FAIL: isolated Docker Compose config did not resolve.\n' >&2
    exit 1
  fi
  python3 - "$fixture_project/real-compose.json" "$fixture_project" <<'PY'
import json
import sys

path, root = sys.argv[1:]
with open(path, encoding="utf-8") as file:
    model = json.load(file)
assert set(model["services"]) == {"app", "bootstrap", "migrate", "postgres", "valkey"}
assert not model.get("configs")
app = model["services"]["app"]
bootstrap = model["services"]["bootstrap"]
assert model["secrets"]["initial_admin_password"]["file"] == (
    f"{root}/secrets/initial_admin_password"
)
assert app["build"]["context"] == root
assert app["build"]["target"] == "runtime"
assert bootstrap["build"]["context"] == root
assert bootstrap["build"]["target"] == "runtime"
assert bootstrap["command"] == ["node", "dist/bootstrap-initial-admin.cjs"]
assert bootstrap.get("entrypoint") is None
assert set(bootstrap.get("networks", {})) == {"default"}
assert app.get("command") is None
assert app.get("entrypoint") is None
assert set(app.get("networks", {})) == {"default"}
assert app["environment"]["RATE_LIMIT_STORE"] == "valkey"
assert app["environment"]["VALKEY_URL"].startswith(("redis://", "rediss://"))
assert app["environment"].get("AUTH_OTP_DEV_CODE", "") == ""
allowed_app = {
    "build", "command", "depends_on", "entrypoint", "environment",
    "healthcheck", "init", "networks", "ports", "read_only", "tmpfs",
    "cap_drop", "security_opt", "restart",
}
unexpected_app_keys = sorted(set(app) - allowed_app)
if unexpected_app_keys:
    raise SystemExit(f"unexpected normalized app keys: {unexpected_app_keys}")
allowed_app_environment = {
    "NODE_ENV", "PORT", "DATABASE_URL", "SESSION_SECRET", "APP_ORIGIN",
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
    "OTEL_EXPORTER_OTLP_ENDPOINT",
}
unexpected_app_environment = sorted(
    set(app.get("environment", {})) - allowed_app_environment
)
if unexpected_app_environment:
    raise SystemExit(
        f"unexpected normalized app environment keys: {unexpected_app_environment}"
    )
allowed_bootstrap = {
    "build", "command", "depends_on", "entrypoint", "environment", "networks",
    "profiles", "restart", "secrets",
}
unexpected_bootstrap_keys = sorted(set(bootstrap) - allowed_bootstrap)
if unexpected_bootstrap_keys:
    raise SystemExit(
        f"unexpected normalized bootstrap keys: {unexpected_bootstrap_keys}"
    )
allowed_bootstrap_environment = {
    "NODE_ENV", "DATABASE_URL", "INITIAL_ADMIN_USERNAME", "INITIAL_ADMIN_NAME",
    "INITIAL_ADMIN_PASSWORD_FILE",
}
if set(bootstrap.get("environment", {})) - allowed_bootstrap_environment:
    raise SystemExit("unexpected normalized bootstrap environment keys")
assert len(bootstrap["secrets"]) == 1
assert bootstrap["secrets"][0]["source"] == "initial_admin_password"
assert bootstrap["secrets"][0]["target"] == "/run/secrets/initial_admin_password"
assert not ({"uid", "gid", "mode"} & set(bootstrap["secrets"][0]))
assert all(
    not service.get("secrets")
    for name, service in model["services"].items()
    if name != "bootstrap"
)
assert all(
    not any(key in service for key in ("env_file", "configs", "volumes_from"))
    for name, service in model["services"].items()
    if name != "bootstrap"
)
assert all(
    not (
        volume.get("source") == f"{root}/secrets/initial_admin_password"
        or volume.get("source", "").startswith(f"{root}/secrets/")
    )
    for name, service in model["services"].items()
    if name != "bootstrap"
    for volume in service.get("volumes", [])
)
PY
  printf 'PASS: actual Docker Compose resolved the isolated fake fixture within the app/bootstrap allowlists.\n'
}

export FAKE_ACL_MODE=""
export FAKE_BOOTSTRAP_MODE=""
export FAKE_APP_MODE=""
export FAKE_COMPOSE_MODE=""

new_fixture
check_real_compose_fixture
run_case "secure owner/group policy and ACL" PASS

new_fixture
printf '!secrets/initial_admin_password\n' >>"$fixture_project/.dockerignore"
run_case "Docker ignore secret re-inclusion" FAIL

new_fixture
: >"$fixture_project/Dockerfile.dockerignore"
run_case "Dockerfile-specific ignore override" FAIL

new_fixture
run_case "missing approved owner/group policy" NOT_VERIFIED normal missing-policy

new_fixture
run_case "missing owner/group approval attestation" NOT_VERIFIED normal missing-owner-attestation

new_fixture
expected_uid="$((expected_uid + 1))"
run_case "insecure owner UID policy" FAIL

new_fixture
expected_gid="$((expected_gid + 1))"
run_case "insecure owner GID policy" FAIL

new_fixture
chmod 777 "$fixture_project"
run_case "writable parent directory" FAIL

new_fixture
chmod 444 "$fixture_secret"
run_case "excessive secret-file mode" FAIL

new_fixture
chmod 600 "$fixture_secret"
run_case "owner-writable secret-file mode" FAIL

new_fixture
FAKE_ACL_MODE="named-file"
run_case "named secret-file ACL" FAIL

new_fixture
FAKE_ACL_MODE="named-directory"
run_case "named parent-directory ACL" FAIL

new_fixture
FAKE_ACL_MODE="default-directory"
run_case "default parent-directory ACL" FAIL

new_fixture
mv "$fixture_secret" "$fixture_project/secrets/other-file"
ln -s "$fixture_project/secrets/other-file" "$fixture_secret"
run_case "symlinked secret file" FAIL

new_fixture
rm "$fixture_secret"
run_case "missing secret file" FAIL

for property in env_file configs volumes_from volumes secrets network_mode; do
  new_fixture
  add_app_property "$property"
  run_case "app alternate exposure key: $property" FAIL
done

new_fixture
add_app_environment_key
run_case "app bootstrap secret environment key" FAIL

new_fixture
add_other_service_secret_volume
run_case "secret bind mount on non-bootstrap service" FAIL

new_fixture
add_unexpected_service
run_case "unexpected Compose service" FAIL

new_fixture
set_app_environment_value "RATE_LIMIT_STORE" "memory"
run_case "production in-memory rate limiter" FAIL

new_fixture
set_app_environment_value "VALKEY_URL" "https://example.invalid"
run_case "invalid Valkey URL scheme" FAIL

new_fixture
set_app_environment_value "AUTH_OTP_DEV_CODE" "123456"
run_case "development OTP code in production" FAIL

new_fixture
run_case "missing app-environment review attestation" NOT_VERIFIED normal approved missing-app-env

new_fixture
FAKE_BOOTSTRAP_MODE="read-failure"
run_case "bootstrap container read failure" FAIL

new_fixture
FAKE_APP_MODE="secret-present"
run_case "app container secret present" FAIL

new_fixture
run_case "missing getfacl tool" NOT_VERIFIED no-acl

new_fixture
FAKE_COMPOSE_MODE="invalid"
run_case "invalid Compose configuration" NOT_VERIFIED

new_fixture
run_case "missing Docker CLI" NOT_VERIFIED no-docker

printf 'All isolated bootstrap-secret preflight tests passed.\n'
