-- UP
CREATE TABLE user_branch_access (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  branch_id BIGINT UNSIGNED NOT NULL,
  granted_by BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_branch_access_user_branch (user_id, branch_id),
  KEY idx_user_branch_access_branch_id (branch_id),
  CONSTRAINT fk_user_branch_access_user_id FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_branch_access_branch_id FOREIGN KEY (branch_id) REFERENCES branches (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_branch_access_granted_by FOREIGN KEY (granted_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO permissions (module_code, code, name, name_en)
SELECT 'core', 'core.branches.view_all', 'Xem dữ liệu mọi chi nhánh', 'View data of all branches'
WHERE NOT EXISTS (SELECT 1 FROM permissions WHERE code = 'core.branches.view_all');

-- DOWN
DELETE FROM permissions WHERE code = 'core.branches.view_all';
DROP TABLE IF EXISTS user_branch_access;
