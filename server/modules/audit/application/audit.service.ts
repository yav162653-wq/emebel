import type { AuditEvent } from "../domain/audit.entity";
import type { AuditSink } from "../domain/audit.repository";

export interface AuditService {
  recordAuditEvent(event: AuditEvent): void;
}

export function createAuditService(sink: AuditSink): AuditService {
  return {
    recordAuditEvent(event) {
      sink.record(event);
    },
  };
}
