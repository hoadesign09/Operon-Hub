-- UP
CREATE TABLE IF NOT EXISTS entity_versions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  audit_log_id BIGINT UNSIGNED NULL,
  module_code VARCHAR(50) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  entity_code VARCHAR(80) NULL,
  entity_label VARCHAR(255) NULL,
  version_no INT UNSIGNED NOT NULL,
  action_type ENUM('CREATE', 'UPDATE', 'CANCEL', 'DELETE', 'STATUS_CHANGE') NOT NULL,
  action_code VARCHAR(80) NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  snapshot_before JSON NULL,
  snapshot_after JSON NULL,
  diff_fields JSON NULL,
  changed_fields_count INT UNSIGNED NOT NULL DEFAULT 0,
  change_summary VARCHAR(500) NULL,
  change_reason TEXT NULL,
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(255) NULL,
  request_id VARCHAR(64) NULL,
  prev_checksum VARCHAR(64) NOT NULL DEFAULT 'GENESIS',
  checksum_sha256 CHAR(64) NOT NULL,
  created_at_ms BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_entity_versions_entity_ver UNIQUE (entity_type, entity_id, version_no),
  INDEX idx_entity_versions_module_action (module_code, action_type, created_at),
  INDEX idx_entity_versions_entity_code (entity_code),
  INDEX idx_entity_versions_actor_id (actor_id, created_at),
  INDEX idx_entity_versions_audit_log_id (audit_log_id),
  INDEX idx_entity_versions_created_at (created_at),
  CONSTRAINT fk_entity_versions_audit_log_id FOREIGN KEY (audit_log_id) REFERENCES audit_logs (id) ON DELETE SET NULL,
  CONSTRAINT fk_entity_versions_actor_id FOREIGN KEY (actor_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE audit_logs
  ADD COLUMN action_type ENUM('CREATE', 'UPDATE', 'CANCEL', 'DELETE', 'STATUS_CHANGE', 'AUTH', 'SYSTEM') NOT NULL DEFAULT 'SYSTEM' AFTER action,
  ADD COLUMN entity_code VARCHAR(80) NULL AFTER entity_id,
  ADD COLUMN version_no INT UNSIGNED NULL AFTER entity_code,
  ADD COLUMN change_reason VARCHAR(500) NULL AFTER new_values,
  ADD COLUMN request_id VARCHAR(64) NULL AFTER ip_address,
  ADD COLUMN user_agent VARCHAR(255) NULL AFTER request_id,
  ADD INDEX idx_audit_logs_action_type_created (action_type, created_at),
  ADD INDEX idx_audit_logs_entity_code (entity_code);

-- DOWN
ALTER TABLE audit_logs
  DROP INDEX idx_audit_logs_entity_code,
  DROP INDEX idx_audit_logs_action_type_created,
  DROP COLUMN user_agent,
  DROP COLUMN request_id,
  DROP COLUMN change_reason,
  DROP COLUMN version_no,
  DROP COLUMN entity_code,
  DROP COLUMN action_type;

DROP TABLE IF EXISTS entity_versions;
