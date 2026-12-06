import assert from "node:assert/strict";
import test from "node:test";
import type { AuditEvent } from "../domain/audit.entity";
import { createAuditService } from "./audit.service";

test("audit application forwards admin events unchanged to the sink", () => {
  const events: AuditEvent[] = [];
  const service = createAuditService({
    record(event) {
      events.push(event);
    },
  });
  const adminEvents: AuditEvent[] = [
    {
      event: "admin.product.updated",
      actorId: 42,
      requestId: "req-7",
      productId: 7,
      changedFields: ["price"],
    },
    {
      event: "admin.order.status.updated",
      actorId: 42,
      orderId: 11,
      status: "Delivered",
    },
  ];

  adminEvents.forEach((event) => service.recordAuditEvent(event));

  assert.deepEqual(events, adminEvents);
});

test("audit application forwards Shopify sync lifecycle events unchanged", () => {
  const events: AuditEvent[] = [];
  const service = createAuditService({
    record(event) {
      events.push(event);
    },
  });
  const operationId = "sync-123";
  const shopifyEvents: AuditEvent[] = [
    { event: "shopify.catalog.sync.started", operationId },
    {
      event: "shopify.catalog.sync.succeeded",
      operationId,
      productCount: 3,
    },
    {
      event: "shopify.catalog.sync.failed",
      operationId,
      productCount: 2,
      errorCode: "SHOPIFY_API_ERROR",
    },
  ];

  shopifyEvents.forEach((event) => service.recordAuditEvent(event));

  assert.deepEqual(events, shopifyEvents);
});
