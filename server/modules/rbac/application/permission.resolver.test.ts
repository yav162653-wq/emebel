import assert from "node:assert/strict";
import test from "node:test";
import { createPermissionResolver } from "./permission.resolver";

test("permission resolver caches by role, returns copies, expires, and invalidates", async () => {
  let now = 0;
  let reads = 0;
  let source = ["product.read"];
  const resolver = createPermissionResolver({
    async findPermissionsForRole() {
      reads += 1;
      return source;
    },
  }, 300_000, () => now);

  const first = await resolver.resolve("manager");
  first.push("staff.manage");
  assert.deepEqual(await resolver.resolve("manager"), ["product.read"]);
  assert.equal(reads, 1);

  source = ["order.read"];
  now = 300_001;
  assert.deepEqual(await resolver.resolve("manager"), ["order.read"]);
  assert.equal(reads, 2);

  source = ["customer.read"];
  resolver.invalidate("manager");
  assert.deepEqual(await resolver.resolve("manager"), ["customer.read"]);
  assert.equal(reads, 3);
});
