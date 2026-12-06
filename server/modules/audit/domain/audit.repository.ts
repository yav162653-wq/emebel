import type { AuditEvent } from "./audit.entity";

export interface AuditSink {
  record(event: AuditEvent): void;
}
