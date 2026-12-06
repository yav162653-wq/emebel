import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("metrics router remains mounted before session and global rate limiting", async () => {
  const appSource = await readFile(new URL("../../../app.ts", import.meta.url), "utf8");
  const metricsMount = appSource.indexOf('app.use("/api", metricsRouter);');
  const sessionMount = appSource.indexOf("session({");
  const limiterMount = appSource.indexOf('app.use("/api", globalLimiter);');

  assert.notEqual(metricsMount, -1);
  assert.notEqual(sessionMount, -1);
  assert.notEqual(limiterMount, -1);
  assert.ok(metricsMount < sessionMount);
  assert.ok(metricsMount < limiterMount);
});
