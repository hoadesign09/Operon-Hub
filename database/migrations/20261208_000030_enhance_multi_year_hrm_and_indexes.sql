-- UP
CREATE TABLE IF NOT EXISTS leave_request_year_splits (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  leave_request_id BIGINT UNSIGNED NOT NULL,
  leave_balance_id BIGINT UNSIGNED NOT NULL,
  year SMALLINT UNSIGNED NOT NULL,
  days DECIMAL(5,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_lrys_request_year UNIQUE (leave_request_id, year),
  INDEX idx_lrys_balance_year (leave_balance_id, year),
  INDEX idx_lrys_year (year),
  CONSTRAINT fk_lrys_leave_request_id FOREIGN KEY (leave_request_id) REFERENCES leave_requests (id) ON DELETE CASCADE,
  CONSTRAINT fk_lrys_leave_balance_id FOREIGN KEY (leave_balance_id) REFERENCES leave_balances (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE leave_balances
  ADD COLUMN carry_over_expiry_date DATE NULL AFTER carried_over_days;

ALTER TABLE holidays
  ADD COLUMN calendar_type ENUM('SOLAR_FIXED', 'LUNAR_VARIABLE', 'ONE_TIME') NOT NULL DEFAULT 'SOLAR_FIXED' AFTER is_paid;

CREATE INDEX idx_proposals_created_deleted ON proposals (deleted_at, created_at);
CREATE INDEX idx_payments_created_deleted ON payment_requests (deleted_at, created_at);
CREATE INDEX idx_it_requests_created_deleted ON it_requests (deleted_at, created_at);
CREATE INDEX idx_car_bookings_start_deleted ON car_bookings (deleted_at, start_time);
CREATE INDEX idx_projects_dates_deleted ON projects (deleted_at, start_date, target_end_date);
CREATE INDEX idx_room_bookings_start_deleted ON room_bookings (deleted_at, start_time);

-- DOWN
DROP INDEX idx_room_bookings_start_deleted ON room_bookings;
DROP INDEX idx_projects_dates_deleted ON projects;
DROP INDEX idx_car_bookings_start_deleted ON car_bookings;
DROP INDEX idx_it_requests_created_deleted ON it_requests;
DROP INDEX idx_payments_created_deleted ON payment_requests;
DROP INDEX idx_proposals_created_deleted ON proposals;

ALTER TABLE holidays DROP COLUMN calendar_type;
ALTER TABLE leave_balances DROP COLUMN carry_over_expiry_date;

DROP TABLE IF EXISTS leave_request_year_splits;
