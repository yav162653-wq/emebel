import assert from "node:assert/strict";
import test from "node:test";
import { LoggerAuditRepository } from "./logger-audit.repository";

test("logger audit repository writes the audit marker and event payload", () => {
  const entries: Array<{ object: Record<string, unknown>; message: string }> = [];
  const repository = new LoggerAuditRepository({
    info(object, message) {
      entries.push({ object, message });
    },
  });
  const event = {
    event: "admin.product.updated",
    actorId: 42,
    requestId: "req-7",
    productId: 7,
    changedFields: ["price"],
  } as const;

  repository.record(event);

  assert.deepEqual(entries, [{
    object: { audit: true, ...event },
    message: "Audit event",
  }]);
});
