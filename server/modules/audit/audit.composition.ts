import { createAuditService } from "./application/audit.service";
import { LoggerAuditRepository } from "./infrastructure/logger-audit.repository";

const auditService = createAuditService(new LoggerAuditRepository());

export const recordAuditEvent = auditService.recordAuditEvent;
