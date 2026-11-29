-- UP
CREATE INDEX idx_notifications_user_created
  ON notifications (user_id, created_at, id);

CREATE INDEX idx_room_bookings_status_schedule
  ON room_bookings (deleted_at, status, start_time, end_time);

CREATE INDEX idx_audit_logs_entity_latest
  ON audit_logs (entity_type, entity_id, id);

CREATE INDEX idx_audit_logs_created_id
  ON audit_logs (created_at, id);

CREATE INDEX idx_employees_deleted_created
  ON employees (deleted_at, created_at);

-- DOWN
DROP INDEX idx_employees_deleted_created ON employees;
DROP INDEX idx_audit_logs_created_id ON audit_logs;
DROP INDEX idx_audit_logs_entity_latest ON audit_logs;
DROP INDEX idx_room_bookings_status_schedule ON room_bookings;
DROP INDEX idx_notifications_user_created ON notifications;
