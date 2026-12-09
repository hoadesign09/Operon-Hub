-- UP
ALTER TABLE projects
  ADD COLUMN crm_account_id BIGINT UNSIGNED NULL AFTER approval_request_id,
  ADD COLUMN crm_contract_id BIGINT UNSIGNED NULL AFTER crm_account_id,
  ADD INDEX idx_projects_crm_account_id (crm_account_id),
  ADD INDEX idx_projects_crm_contract_id (crm_contract_id),
  ADD CONSTRAINT fk_projects_crm_account_id FOREIGN KEY (crm_account_id) REFERENCES crm_accounts (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_projects_crm_contract_id FOREIGN KEY (crm_contract_id) REFERENCES crm_contracts (id) ON DELETE SET NULL;

-- DOWN
ALTER TABLE projects
  DROP FOREIGN KEY fk_projects_crm_contract_id,
  DROP FOREIGN KEY fk_projects_crm_account_id,
  DROP INDEX idx_projects_crm_contract_id,
  DROP INDEX idx_projects_crm_account_id,
  DROP COLUMN crm_contract_id,
  DROP COLUMN crm_account_id;
