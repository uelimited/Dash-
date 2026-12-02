CREATE TABLE IF NOT EXISTS dash_workspace (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL DEFAULT 0,
  initialized INTEGER NOT NULL DEFAULT 0
) STRICT;
INSERT OR IGNORE INTO dash_workspace (id) VALUES (1);

CREATE TABLE IF NOT EXISTS dash_projects (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  details TEXT NOT NULL CHECK (json_valid(details))
) STRICT;

CREATE TABLE IF NOT EXISTS dash_records (
  project_id TEXT NOT NULL REFERENCES dash_projects(id) ON DELETE CASCADE,
  register_name TEXT NOT NULL,
  id TEXT NOT NULL,
  position INTEGER NOT NULL,
  record_data TEXT NOT NULL CHECK (json_valid(record_data)),
  PRIMARY KEY (project_id, register_name, id)
) STRICT;

CREATE TABLE IF NOT EXISTS dash_productivity (
  id TEXT PRIMARY KEY,
  record_data TEXT NOT NULL CHECK (json_valid(record_data))
) STRICT;
