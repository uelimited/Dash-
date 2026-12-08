-- Every Dash table (SQLite). The data itself is in backend/data/dash.sqlite, which is committed to Git.
-- The app creates any missing table from this file when it opens the database: CREATE ... IF NOT EXISTS only,
-- so existing tables and data are never dropped or changed.
--
-- Same tables, columns and keys as the MySQL database this replaced, with these SQLite equivalents:
--   text that was case-insensitive in MySQL (utf8mb4_unicode_ci) is COLLATE NOCASE, so project codes,
--     Document Nos. and sorting behave as before; ids that were case-sensitive (utf8mb4_bin) stay binary
--   ENUM is TEXT with a CHECK of the allowed values; JSON is TEXT checked with json_valid()
--   DATE is 'YYYY-MM-DD' text; TIMESTAMP is 'YYYY-MM-DD HH:MM:SS.mmm' local-time text
--   DECIMAL is NUMERIC; MySQL's ON UPDATE CURRENT_TIMESTAMP is an AFTER UPDATE trigger

-- ── Dash workspace ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dash_workspace (
  id INTEGER NOT NULL PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0,
  initialized INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now','localtime'))
);

CREATE TABLE IF NOT EXISTS dash_projects (
  id TEXT NOT NULL PRIMARY KEY,
  position INTEGER NOT NULL,
  name TEXT NOT NULL COLLATE NOCASE,
  code TEXT NOT NULL COLLATE NOCASE,
  details TEXT NOT NULL CHECK (json_valid(details))
);

-- One row per register entry (items, design, fronts, milestones, expenses, bills, recurring, history, stock, monthly).
CREATE TABLE IF NOT EXISTS dash_records (
  project_id TEXT NOT NULL,
  register_name TEXT NOT NULL COLLATE NOCASE,
  id TEXT NOT NULL,
  position INTEGER NOT NULL,
  record_data TEXT NOT NULL CHECK (json_valid(record_data)),
  PRIMARY KEY (project_id, register_name, id),
  CONSTRAINT dash_records_project_fk FOREIGN KEY (project_id) REFERENCES dash_projects (id) ON DELETE CASCADE
);

-- ── Trackers ───────────────────────────────────────────────────
-- A tracker project has the same id as its dashboard project (dash_projects).
CREATE TABLE IF NOT EXISTS tracker_projects (
  id TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,
  code TEXT NOT NULL COLLATE NOCASE,
  name TEXT NOT NULL COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now','localtime')),
  CONSTRAINT tracker_projects_code UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS tracker_tds_items (
  id TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,
  project_id TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  s_no INTEGER,
  service TEXT NOT NULL COLLATE NOCASE,
  document_no TEXT NOT NULL COLLATE NOCASE,
  description TEXT NOT NULL COLLATE NOCASE,
  quantity TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  unit TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  tender_makes TEXT NOT NULL COLLATE NOCASE,
  proposed_makes TEXT NOT NULL COLLATE NOCASE,
  installation_priority TEXT COLLATE NOCASE CHECK (installation_priority IN ('First Fix','Second Fix','Third Fix','Last Fix')),
  priority TEXT COLLATE NOCASE CHECK (priority IN ('A','B','C')),
  lead_time_days INTEGER,
  remarks TEXT NOT NULL COLLATE NOCASE,
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now','localtime')),
  CONSTRAINT tracker_tds_document UNIQUE (project_id, document_no),
  CONSTRAINT tracker_tds_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tracker_tds_order ON tracker_tds_items (project_id, position);

CREATE TABLE IF NOT EXISTS tracker_tds_revisions (
  item_id TEXT NOT NULL COLLATE NOCASE,
  revision INTEGER NOT NULL,
  target_date TEXT,
  submission_date TEXT,
  status TEXT COLLATE NOCASE CHECK (status IN ('Approved','Approved with Comments','Review & Resubmit','Rejected','Under Review')),
  reply_date TEXT,
  comment TEXT NOT NULL COLLATE NOCASE,
  PRIMARY KEY (item_id, revision),
  CONSTRAINT tracker_tds_revision_item_fk FOREIGN KEY (item_id) REFERENCES tracker_tds_items (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tracker_procurement_items (
  id TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,
  project_id TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  s_no INTEGER,
  service TEXT NOT NULL COLLATE NOCASE,
  document_no TEXT NOT NULL COLLATE NOCASE,
  description TEXT NOT NULL COLLATE NOCASE,
  installation_priority TEXT COLLATE NOCASE CHECK (installation_priority IN ('First Fix','Second Fix','Third Fix','Last Fix')),
  priority TEXT COLLATE NOCASE CHECK (priority IN ('A','B','C')),
  boq_qty TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  unit TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  tender_makes TEXT NOT NULL COLLATE NOCASE,
  final_make TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  vendor TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  lead_time_days INTEGER,
  rfq_date TEXT,
  quotes_received INTEGER,
  rfq_status TEXT COLLATE NOCASE CHECK (rfq_status IN ('Done','Pending')),
  rfq_target_date TEXT,
  comparison_date TEXT,
  comparison_status TEXT COLLATE NOCASE CHECK (comparison_status IN ('Under Preparation','Sent for Approval','Approved')),
  comparison_target_date TEXT,
  po_target_date TEXT,
  order_type TEXT COLLATE NOCASE CHECK (order_type IN ('PO','LOI')),
  po_no TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  po_date TEXT,
  order_qty NUMERIC,
  order_value NUMERIC,
  indent_no TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  indent_date TEXT,
  indent_qty NUMERIC,
  mfg_clearance_date TEXT,
  remarks TEXT NOT NULL COLLATE NOCASE,
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now','localtime')),
  CONSTRAINT tracker_procurement_document UNIQUE (project_id, document_no),
  CONSTRAINT tracker_procurement_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tracker_procurement_order ON tracker_procurement_items (project_id, position);

-- Delivery lots of a procurement item (Lot 1, 2, …).
CREATE TABLE IF NOT EXISTS tracker_procurement_lots (
  item_id TEXT NOT NULL COLLATE NOCASE,
  lot INTEGER NOT NULL,
  required_qty NUMERIC,
  required_by TEXT,
  delivered_qty NUMERIC,
  delivery_date TEXT,
  dc_no TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  PRIMARY KEY (item_id, lot),
  CONSTRAINT tracker_procurement_lot_item_fk FOREIGN KEY (item_id) REFERENCES tracker_procurement_items (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tracker_drawing_items (
  id TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,
  project_id TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  service TEXT NOT NULL COLLATE NOCASE,
  title TEXT NOT NULL COLLATE NOCASE,
  drawing_type TEXT NOT NULL COLLATE NOCASE,
  area TEXT COLLATE NOCASE,
  lod_model TEXT COLLATE NOCASE,
  ref_drawing_no TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  ref_rev TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  received_date TEXT,
  transmittal_in TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  lod_convert TEXT COLLATE NOCASE,
  lod_submitted TEXT,
  lod_target TEXT,
  lod_status TEXT COLLATE NOCASE CHECK (lod_status IN ('Approved','Approved with Comments','Review & Resubmit','Rejected')),
  our_drawing_no TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  target_submission TEXT,
  r0_submitted TEXT,
  r0_transmittal TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  r0_returned TEXT,
  r0_status TEXT COLLATE NOCASE CHECK (r0_status IN ('Approved','Approved with Comments','Review & Resubmit','Rejected')),
  r1_submitted TEXT,
  r1_transmittal TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  r1_returned TEXT,
  r1_status TEXT COLLATE NOCASE CHECK (r1_status IN ('Approved','Approved with Comments','Review & Resubmit','Rejected')),
  r2_submitted TEXT,
  r2_transmittal TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  r2_returned TEXT,
  r2_status TEXT COLLATE NOCASE CHECK (r2_status IN ('Approved','Approved with Comments','Review & Resubmit','Rejected')),
  r3_submitted TEXT,
  r3_transmittal TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  r3_returned TEXT,
  r3_status TEXT COLLATE NOCASE CHECK (r3_status IN ('Approved','Approved with Comments','Review & Resubmit','Rejected')),
  issued_date TEXT,
  hard_copies INTEGER,
  asbuilt_rev TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  asbuilt_date TEXT,
  asbuilt_status TEXT COLLATE NOCASE CHECK (asbuilt_status IN ('Submitted','Approved','Approved with Comments','Review & Resubmit')),
  remarks TEXT NOT NULL COLLATE NOCASE,
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now','localtime')),
  CONSTRAINT tracker_drawing_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tracker_drawing_order ON tracker_drawing_items (project_id, position);

CREATE TABLE IF NOT EXISTS tracker_wms_items (
  id TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,
  project_id TEXT NOT NULL COLLATE NOCASE,
  position INTEGER NOT NULL,
  discipline TEXT NOT NULL COLLATE NOCASE,
  title TEXT NOT NULL COLLATE NOCASE,
  document_no TEXT NOT NULL COLLATE NOCASE,
  priority TEXT COLLATE NOCASE CHECK (priority IN ('P1','P2','P3')),
  critical INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL COLLATE NOCASE DEFAULT 'Pending',
  target_date TEXT,
  submission_date TEXT,
  review_status TEXT COLLATE NOCASE,
  approved_rev TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  approved_date TEXT,
  consultant_comments TEXT NOT NULL COLLATE NOCASE,
  remarks TEXT NOT NULL COLLATE NOCASE,
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f','now','localtime')),
  CONSTRAINT tracker_wms_document UNIQUE (project_id, document_no),
  CONSTRAINT tracker_wms_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects (id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS tracker_wms_order ON tracker_wms_items (project_id, position);

-- ── updated_at, like MySQL's ON UPDATE CURRENT_TIMESTAMP ─────────
CREATE TRIGGER IF NOT EXISTS dash_workspace_touch AFTER UPDATE ON dash_workspace FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at
BEGIN UPDATE dash_workspace SET updated_at=strftime('%Y-%m-%d %H:%M:%f','now','localtime') WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS tracker_tds_items_touch AFTER UPDATE ON tracker_tds_items FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at
BEGIN UPDATE tracker_tds_items SET updated_at=strftime('%Y-%m-%d %H:%M:%f','now','localtime') WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS tracker_procurement_items_touch AFTER UPDATE ON tracker_procurement_items FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at
BEGIN UPDATE tracker_procurement_items SET updated_at=strftime('%Y-%m-%d %H:%M:%f','now','localtime') WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS tracker_drawing_items_touch AFTER UPDATE ON tracker_drawing_items FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at
BEGIN UPDATE tracker_drawing_items SET updated_at=strftime('%Y-%m-%d %H:%M:%f','now','localtime') WHERE id=NEW.id; END;
CREATE TRIGGER IF NOT EXISTS tracker_wms_items_touch AFTER UPDATE ON tracker_wms_items FOR EACH ROW WHEN NEW.updated_at IS OLD.updated_at
BEGIN UPDATE tracker_wms_items SET updated_at=strftime('%Y-%m-%d %H:%M:%f','now','localtime') WHERE id=NEW.id; END;
