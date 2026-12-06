import { logger } from "../../../config/logger";
import type { AuditEvent } from "../domain/audit.entity";
import type { AuditSink } from "../domain/audit.repository";

interface AuditLogger {
  info(object: Record<string, unknown>, message: string): void;
}

export class LoggerAuditRepository implements AuditSink {
  constructor(
    private readonly auditLogger: AuditLogger = logger.child({ subsystem: "audit" }),
  ) {}

  record(event: AuditEvent): void {
    this.auditLogger.info({ audit: true, ...event }, "Audit event");
  }
}
