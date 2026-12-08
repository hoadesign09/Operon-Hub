-- UP
CREATE TABLE IF NOT EXISTS fiscal_years (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  year SMALLINT UNSIGNED NOT NULL,
  code VARCHAR(20) NOT NULL,
  name VARCHAR(120) NOT NULL,
  name_en VARCHAR(120) NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status ENUM('OPEN', 'SOFT_CLOSED', 'LOCKED') NOT NULL DEFAULT 'OPEN',
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  closed_at TIMESTAMP NULL DEFAULT NULL,
  closed_by BIGINT UNSIGNED NULL,
  locked_at TIMESTAMP NULL DEFAULT NULL,
  locked_by BIGINT UNSIGNED NULL,
  note VARCHAR(500) NULL,
  created_by BIGINT UNSIGNED NULL,
  updated_by BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  CONSTRAINT uq_fiscal_years_year UNIQUE (year),
  CONSTRAINT uq_fiscal_years_code UNIQUE (code),
  INDEX idx_fiscal_years_status (status),
  INDEX idx_fiscal_years_is_default (is_default),
  INDEX idx_fiscal_years_deleted_at (deleted_at),
  CONSTRAINT fk_fiscal_years_closed_by FOREIGN KEY (closed_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_fiscal_years_locked_by FOREIGN KEY (locked_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_fiscal_years_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_fiscal_years_updated_by FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS fiscal_year_rollover_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  source_year SMALLINT UNSIGNED NOT NULL,
  target_year SMALLINT UNSIGNED NOT NULL,
  module_code VARCHAR(50) NOT NULL,
  branch_id BIGINT UNSIGNED NULL,
  status ENUM('COMPLETED', 'PARTIAL', 'FAILED') NOT NULL DEFAULT 'COMPLETED',
  summary_json JSON NOT NULL,
  actor_user_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fyrl_target_module (target_year, module_code, branch_id),
  INDEX idx_fyrl_source_year (source_year),
  INDEX idx_fyrl_created_at (created_at),
  CONSTRAINT fk_fyrl_branch_id FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE SET NULL,
  CONSTRAINT fk_fyrl_actor_user_id FOREIGN KEY (actor_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS document_sequences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  doc_type VARCHAR(40) NOT NULL,
  scope_key VARCHAR(40) NOT NULL DEFAULT 'GLOBAL',
  period_key VARCHAR(16) NOT NULL,
  last_seq INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT uq_document_sequences_key UNIQUE (doc_type, scope_key, period_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO fiscal_years (
  year,
  code,
  name,
  name_en,
  start_date,
  end_date,
  status,
  is_default,
  note
)
VALUES (
  YEAR(CURDATE()),
  CONCAT('FY', YEAR(CURDATE())),
  CONCAT('Năm làm việc ', YEAR(CURDATE())),
  CONCAT('Fiscal Year ', YEAR(CURDATE())),
  CONCAT(YEAR(CURDATE()), '-01-01'),
  CONCAT(YEAR(CURDATE()), '-12-31'),
  'OPEN',
  1,
  'Khởi tạo mặc định theo năm dương lịch'
);

-- DOWN
DROP TABLE IF EXISTS document_sequences;
DROP TABLE IF EXISTS fiscal_year_rollover_logs;
DROP TABLE IF EXISTS fiscal_years;
