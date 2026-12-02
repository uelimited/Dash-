-- Shared by every tracker (TDS, Requirement, WMS …). Applied by backend/mysql/setup.mjs.
CREATE TABLE IF NOT EXISTS tracker_projects (
  id CHAR(36) NOT NULL PRIMARY KEY,
  code VARCHAR(100) NOT NULL,
  name VARCHAR(250) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY tracker_projects_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
