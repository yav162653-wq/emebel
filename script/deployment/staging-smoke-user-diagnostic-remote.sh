#!/usr/bin/env bash
set -Eeuo pipefail

if [[ "$#" -ne 3 ]]; then
  echo "Expected the temporary key directory and encrypted credentials." >&2
  exit 2
fi

key_directory="$1"
encrypted_key="$2"
encrypted_payload="$3"
if [[ ! "$key_directory" =~ ^/run/emebel-smoke-diagnostic\.[A-Za-z0-9]+$ ||
      ! "$encrypted_key" =~ ^[A-Za-z0-9+/]+={0,2}$ ||
      ! "$encrypted_payload" =~ ^[A-Za-z0-9+/]+={0,2}$ ]]; then
  echo "Invalid encrypted staging diagnostic input." >&2
  exit 2
fi
if [[ ! -r "$key_directory/private.pem" ]]; then
  echo "The temporary diagnostic private key is unavailable." >&2
  exit 1
fi

cleanup() {
  rm -rf -- "$key_directory"
}
trap cleanup EXIT

mapfile -t app_containers < <(
  docker ps --quiet \
    --filter "label=com.docker.compose.project=emebel-staging" \
    --filter "label=com.docker.compose.service=app"
)
if [[ "${#app_containers[@]}" -ne 1 ]]; then
  echo "Expected exactly one running staging application container." >&2
  exit 1
fi
app_container="${app_containers[0]}"

database_name="$(docker exec "$app_container" node -e 'const url = new URL(process.env.DATABASE_URL); process.stdout.write(decodeURIComponent(url.pathname.slice(1)))')"
if [[ "$database_name" != "emebel_staging" ]]; then
  echo "Refusing to query a database other than emebel_staging." >&2
  exit 1
fi

encrypted_key_path="$key_directory/aes-key.enc"
decrypted_key_path="$key_directory/aes-key.bin"
printf '%s' "$encrypted_key" | base64 --decode > "$encrypted_key_path"
chmod 600 "$encrypted_key_path"
openssl pkeyutl -decrypt \
  -inkey "$key_directory/private.pem" \
  -in "$encrypted_key_path" \
  -out "$decrypted_key_path" \
  -pkeyopt rsa_padding_mode:oaep \
  -pkeyopt rsa_oaep_md:sha256
chmod 600 "$decrypted_key_path"

node_probe='
import { createDecipheriv } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const [keyLine, payloadLine] = Buffer.concat(chunks).toString("utf8").trim().split("\n");
const key = Buffer.from(keyLine ?? "", "base64");
let plaintext;
try {
  const envelope = JSON.parse(Buffer.from(payloadLine ?? "", "base64").toString("utf8"));
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(envelope.iv, "base64"));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
  plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]);
} catch {
  console.error("The staging diagnostic payload could not be decrypted.");
  process.exitCode = 1;
}

if (!plaintext) {
  process.exitCode = 1;
} else {
  let credentials;
  try {
    credentials = JSON.parse(plaintext.toString("utf8"));
  } catch {
    console.error("The staging diagnostic credentials are invalid.");
    process.exitCode = 1;
  }
  plaintext.fill(0);
  key.fill(0);
  const username = credentials?.username?.trim().toLowerCase();
  const password = credentials?.password;
  if (!/^[a-z0-9][a-z0-9_.-]{2,49}$/.test(username ?? "") ||
      typeof password !== "string" ||
      password.length === 0) {
    console.error("The staging diagnostic credentials are invalid.");
    process.exitCode = 1;
  } else {
    const prisma = new PrismaClient();
    try {
      const rows = await prisma.$queryRaw`
        SELECT u."username", u."isActive", c."passwordHash"
        FROM "users" AS u
        LEFT JOIN "identities" AS i
          ON i."userId" = u."id"
         AND i."provider" = ${"local"}
         AND i."providerUserId" = u."username"
        LEFT JOIN "credentials" AS c ON c."identityId" = i."id"
        WHERE u."username" = ${username}
        LIMIT 1
      `;
      const user = rows[0];
      const active = user?.isActive === true;
      const hasLocalCredential = typeof user?.passwordHash === "string" &&
        user.passwordHash.length > 0;
      const passwordMatch = active && hasLocalCredential
        ? await bcrypt.compare(password, user.passwordHash)
        : null;
      console.log(`USER_FOUND=${Boolean(user)}`);
      console.log(`IS_ACTIVE=${user ? String(user.isActive) : "not_applicable"}`);
      console.log(`LOCAL_CREDENTIAL=${user ? String(hasLocalCredential) : "not_applicable"}`);
      console.log(`PASSWORD_MATCH=${passwordMatch === null ? "not_applicable" : String(passwordMatch)}`);
    } catch {
      console.error("The staging account query failed.");
      process.exitCode = 1;
    } finally {
      await prisma.$disconnect();
    }
  }
}
'

{
  base64 < "$decrypted_key_path" | tr -d '\n'
  printf '\n%s' "$encrypted_payload"
} | docker exec -i "$app_container" node --input-type=module -e "$node_probe"
