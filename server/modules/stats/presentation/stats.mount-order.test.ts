import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("stats router remains mounted after global rate limiting and CSRF middleware", async () => {
  const appSource = await readFile(new URL("../../../app.ts", import.meta.url), "utf8");
  const limiterMount = appSource.indexOf('app.use("/api", globalLimiter);');
  const csrfMount = appSource.indexOf('app.use("/api", csrfMiddleware);');
  const statsMount = appSource.indexOf('app.use("/api/stats"');

  assert.notEqual(limiterMount, -1);
  assert.notEqual(csrfMount, -1);
  assert.notEqual(statsMount, -1);
  assert.ok(statsMount > limiterMount);
  assert.ok(statsMount > csrfMount);
});
