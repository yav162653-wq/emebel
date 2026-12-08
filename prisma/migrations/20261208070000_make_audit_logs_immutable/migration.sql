CREATE FUNCTION prevent_audit_log_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Audit log records are immutable' USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER identity_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON identity_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

CREATE TRIGGER staff_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON staff_audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
