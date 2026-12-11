import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const config = await readFile(new URL("../../nginx/emebel-staging.conf", import.meta.url), "utf8");
const deployment = await readFile(new URL("./deploy-staging-remote.sh", import.meta.url), "utf8");
const rollback = await readFile(new URL("./rollback-staging-remote.sh", import.meta.url), "utf8");

test("staging Nginx preserves the application-generated CSP", () => {
  assert.match(config, /proxy_pass http:\/\/127\.0\.0\.1:5000;/);
  assert.doesNotMatch(config, /^\s*(?:proxy_hide_header|add_header)\s+Content-Security-Policy\b/im);
  assert.match(deployment, /nginx\/emebel-staging\.conf/);
  assert.match(deployment, /sudo nginx -t/);
  assert.match(deployment, /sudo systemctl reload nginx/);
  assert.match(deployment, /emebel-staging\.previous\.conf/);
  assert.match(rollback, /emebel-staging\.previous\.conf/);
  assert.match(rollback, /restore_staging_nginx_config/);
  assert.match(deployment, /emebel-staging\.modified\.marker/);
  assert.match(rollback, /emebel-staging\.modified\.marker/);
  assert.match(
    deployment,
    /sudo touch "\$release_dir\/nginx\/emebel-staging\.modified\.marker"[\s\S]*?sudo install -m 0644 "\$release_dir\/nginx\/emebel-staging\.conf"/,
  );
  assert.ok(
    rollback.indexOf("restore_staging_nginx_config") < rollback.indexOf("rollback_image_reference="),
    "Nginx must be restored before the application rollback starts",
  );
});
