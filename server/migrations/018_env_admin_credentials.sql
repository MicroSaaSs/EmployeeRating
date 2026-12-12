ALTER TABLE admin_credentials
  ADD COLUMN managed_by_env boolean NOT NULL DEFAULT false,
  ADD COLUMN enabled boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX admin_credentials_env_singleton ON admin_credentials (managed_by_env) WHERE managed_by_env;

DELETE FROM sessions WHERE admin;
