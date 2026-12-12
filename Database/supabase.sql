CREATE SCHEMA IF NOT EXISTS dash_live;
REVOKE ALL ON SCHEMA dash_live FROM PUBLIC;

CREATE TABLE IF NOT EXISTS dash_live.dash_workspace (
  id integer PRIMARY KEY CHECK (id = 1),
  version bigint NOT NULL DEFAULT 0,
  initialized integer NOT NULL DEFAULT 0 CHECK (initialized IN (0, 1))
);

CREATE TABLE IF NOT EXISTS dash_live.dash_projects (
  id text COLLATE "C" PRIMARY KEY,
  position integer NOT NULL,
  name text NOT NULL,
  code text NOT NULL,
  details text NOT NULL CHECK (jsonb_typeof(details::jsonb) = 'object')
);

-- The tracker sheets reuse this register. Material and procurement fields share
-- register_name 'items', drawings use 'design', and method statements use 'wms'.
-- Project document category and discipline are stored in project-document metadata.
CREATE TABLE IF NOT EXISTS dash_live.dash_records (
  project_id text COLLATE "C" NOT NULL REFERENCES dash_live.dash_projects(id) ON DELETE CASCADE,
  register_name text COLLATE "C" NOT NULL,
  id text COLLATE "C" NOT NULL,
  position integer NOT NULL,
  record_data text NOT NULL CHECK (jsonb_typeof(record_data::jsonb) = 'object'),
  PRIMARY KEY (project_id, register_name, id)
);

CREATE TABLE IF NOT EXISTS dash_live.dash_productivity (
  id text COLLATE "C" PRIMARY KEY,
  record_data text NOT NULL CHECK (jsonb_typeof(record_data::jsonb) = 'object')
);

ALTER TABLE dash_live.dash_workspace ENABLE ROW LEVEL SECURITY;
ALTER TABLE dash_live.dash_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE dash_live.dash_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE dash_live.dash_productivity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA dash_live FROM PUBLIC;

DO $grant_check$
DECLARE restricted_role text;
BEGIN
  FOREACH restricted_role IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = restricted_role) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA dash_live FROM %I', restricted_role);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA dash_live FROM %I', restricted_role);
    END IF;
  END LOOP;
END
$grant_check$;

CREATE TABLE IF NOT EXISTS dash_live.employee_directory (
  email text PRIMARY KEY CHECK (email = lower(email)),
  display_name text NOT NULL
);
ALTER TABLE dash_live.employee_directory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON dash_live.employee_directory FROM PUBLIC, anon, authenticated;
