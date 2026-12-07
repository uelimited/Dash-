-- Every Dash table, in one place. Applied by "npm run db:setup" (backend/mysql/setup.mjs) and by backend/auth/init-host.mjs.
-- CREATE TABLE IF NOT EXISTS only: running it again keeps existing data. Changes to an existing table go in a migrate.mjs
-- next to that tracker (see backend/trackers/tds/migrate.mjs).

-- ── Dash workspace ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS dash_workspace (
  id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  initialized BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

INSERT IGNORE INTO dash_workspace (id, version, initialized) VALUES (1, 0, FALSE);

CREATE TABLE IF NOT EXISTS dash_projects (
  id VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  position INT UNSIGNED NOT NULL,
  name VARCHAR(250) NOT NULL,
  code VARCHAR(100) NOT NULL,
  details JSON NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS dash_records (
  project_id VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  register_name VARCHAR(32) NOT NULL,
  id VARCHAR(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  position INT UNSIGNED NOT NULL,
  record_data JSON NOT NULL,
  PRIMARY KEY (project_id, register_name, id),
  CONSTRAINT dash_records_project_fk FOREIGN KEY (project_id) REFERENCES dash_projects(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- ── Trackers ───────────────────────────────────────────────────
-- Shared by every tracker (TDS, Procurement, Drawing, WMS). Applied by backend/mysql/setup.mjs.
CREATE TABLE IF NOT EXISTS tracker_projects (
  id CHAR(36) NOT NULL PRIMARY KEY,
  code VARCHAR(100) NOT NULL,
  name VARCHAR(250) NOT NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY tracker_projects_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- TDS tracker – Material Approval Submittal (MAS) format.
-- One row per material submittal. Each submission cycle (R0, R1, R2 …) is a row in tracker_tds_revisions
-- with its own target date, submission date, status and comment.
-- "Latest Status" is not stored: it is the status of the highest revision (empty = Not Submitted).
-- proposed_makes holds a JSON array of 1–2 make names.
CREATE TABLE IF NOT EXISTS tracker_tds_items (
  id CHAR(36) NOT NULL PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  position INT UNSIGNED NOT NULL,
  s_no SMALLINT UNSIGNED NULL,
  service VARCHAR(20) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  description VARCHAR(500) NOT NULL,
  quantity VARCHAR(100) NOT NULL DEFAULT '',
  unit VARCHAR(30) NOT NULL DEFAULT '',
  tender_makes TEXT NOT NULL,
  proposed_makes TEXT NOT NULL,
  installation_priority ENUM('First Fix','Second Fix','Third Fix','Last Fix') NULL,
  priority ENUM('A','B','C') NULL,
  lead_time_days SMALLINT UNSIGNED NULL,
  remarks TEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY tracker_tds_document (project_id, document_no),
  KEY tracker_tds_order (project_id, position),
  CONSTRAINT tracker_tds_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tracker_tds_revisions (
  item_id CHAR(36) NOT NULL,
  revision TINYINT UNSIGNED NOT NULL,
  target_date DATE NULL,
  submission_date DATE NULL,
  status ENUM('Approved','Approved with Comments','Review & Resubmit','Rejected','Under Review') NULL,
  reply_date DATE NULL,
  comment TEXT NOT NULL,
  PRIMARY KEY (item_id, revision),
  CONSTRAINT tracker_tds_revision_item_fk FOREIGN KEY (item_id) REFERENCES tracker_tds_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Procurement & Delivery tracker. One row per material package (same Document No. as the TDS tracker).
-- Each delivery lot (Lot 1, Lot 2 …) is a row in tracker_procurement_lots.
-- Not stored (worked out from these columns): Expected Delivery, Total Delivered, Balance, Delivery %, Current Stage
-- and the TDS status, which is read live from the TDS tracker by Document No.
CREATE TABLE IF NOT EXISTS tracker_procurement_items (
  id CHAR(36) NOT NULL PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  position INT UNSIGNED NOT NULL,
  s_no SMALLINT UNSIGNED NULL,
  service VARCHAR(20) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  description VARCHAR(500) NOT NULL,
  installation_priority ENUM('First Fix','Second Fix','Third Fix','Last Fix') NULL,
  priority ENUM('A','B','C') NULL,
  boq_qty VARCHAR(100) NOT NULL DEFAULT '',
  unit VARCHAR(30) NOT NULL DEFAULT '',
  tender_makes TEXT NOT NULL,
  final_make VARCHAR(200) NOT NULL DEFAULT '',
  vendor VARCHAR(200) NOT NULL DEFAULT '',
  lead_time_days SMALLINT UNSIGNED NULL,
  rfq_date DATE NULL,
  quotes_received SMALLINT UNSIGNED NULL,
  rfq_status ENUM('Done','Pending') NULL,
  rfq_target_date DATE NULL,
  comparison_date DATE NULL,
  comparison_status ENUM('Under Preparation','Sent for Approval','Approved') NULL,
  comparison_target_date DATE NULL,
  po_target_date DATE NULL,
  order_type ENUM('PO','LOI') NULL,
  po_no VARCHAR(100) NOT NULL DEFAULT '',
  po_date DATE NULL,
  order_qty DECIMAL(14,3) NULL,
  order_value DECIMAL(16,2) NULL,
  indent_no VARCHAR(100) NOT NULL DEFAULT '',
  indent_date DATE NULL,
  indent_qty DECIMAL(14,3) NULL,
  mfg_clearance_date DATE NULL,
  remarks TEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY tracker_procurement_document (project_id, document_no),
  KEY tracker_procurement_order (project_id, position),
  CONSTRAINT tracker_procurement_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tracker_procurement_lots (
  item_id CHAR(36) NOT NULL,
  lot TINYINT UNSIGNED NOT NULL,
  required_qty DECIMAL(14,3) NULL,
  required_by DATE NULL,
  delivered_qty DECIMAL(14,3) NULL,
  delivery_date DATE NULL,
  dc_no VARCHAR(100) NOT NULL DEFAULT '',
  PRIMARY KEY (item_id, lot),
  CONSTRAINT tracker_procurement_lot_item_fk FOREIGN KEY (item_id) REFERENCES tracker_procurement_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Drawing tracker: one row per drawing (GFC received, LOD conversion, submissions R0–R3, issue to site, as-built).
-- Not stored (worked out from these columns): Latest Rev, Latest Status, Days with Consultant, Approved Date.
CREATE TABLE IF NOT EXISTS tracker_drawing_items (
  id CHAR(36) NOT NULL PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  position INT UNSIGNED NOT NULL,
  service VARCHAR(30) NOT NULL,
  title VARCHAR(300) NOT NULL,
  drawing_type VARCHAR(60) NOT NULL,
  area VARCHAR(40) NULL,
  lod_model VARCHAR(10) NULL,
  ref_drawing_no VARCHAR(150) NOT NULL DEFAULT '',
  ref_rev VARCHAR(20) NOT NULL DEFAULT '',
  received_date DATE NULL,
  transmittal_in VARCHAR(100) NOT NULL DEFAULT '',
  lod_convert VARCHAR(10) NULL,
  lod_submitted DATE NULL,
  lod_target DATE NULL,
  lod_status ENUM('Approved','Approved with Comments','Review & Resubmit','Rejected') NULL,
  our_drawing_no VARCHAR(150) NOT NULL DEFAULT '',
  target_submission DATE NULL,
  r0_submitted DATE NULL,
  r0_transmittal VARCHAR(100) NOT NULL DEFAULT '',
  r0_returned DATE NULL,
  r0_status ENUM('Approved','Approved with Comments','Review & Resubmit','Rejected') NULL,
  r1_submitted DATE NULL,
  r1_transmittal VARCHAR(100) NOT NULL DEFAULT '',
  r1_returned DATE NULL,
  r1_status ENUM('Approved','Approved with Comments','Review & Resubmit','Rejected') NULL,
  r2_submitted DATE NULL,
  r2_transmittal VARCHAR(100) NOT NULL DEFAULT '',
  r2_returned DATE NULL,
  r2_status ENUM('Approved','Approved with Comments','Review & Resubmit','Rejected') NULL,
  r3_submitted DATE NULL,
  r3_transmittal VARCHAR(100) NOT NULL DEFAULT '',
  r3_returned DATE NULL,
  r3_status ENUM('Approved','Approved with Comments','Review & Resubmit','Rejected') NULL,
  issued_date DATE NULL,
  hard_copies SMALLINT UNSIGNED NULL,
  asbuilt_rev VARCHAR(20) NOT NULL DEFAULT '',
  asbuilt_date DATE NULL,
  asbuilt_status ENUM('Submitted','Approved','Approved with Comments','Review & Resubmit') NULL,
  remarks TEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY tracker_drawing_order (project_id, position),
  CONSTRAINT tracker_drawing_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- WMS tracker: Work Method Statement control log, one row per method statement.
CREATE TABLE IF NOT EXISTS tracker_wms_items (
  id CHAR(36) NOT NULL PRIMARY KEY,
  project_id CHAR(36) NOT NULL,
  position INT UNSIGNED NOT NULL,
  discipline VARCHAR(20) NOT NULL,
  title VARCHAR(500) NOT NULL,
  document_no VARCHAR(100) NOT NULL,
  priority ENUM('P1','P2','P3') NULL,
  critical TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending',
  target_date DATE NULL,
  submission_date DATE NULL,
  review_status VARCHAR(30) NULL,
  approved_rev VARCHAR(20) NOT NULL DEFAULT '',
  approved_date DATE NULL,
  consultant_comments TEXT NOT NULL,
  remarks TEXT NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY tracker_wms_document (project_id, document_no),
  KEY tracker_wms_order (project_id, position),
  CONSTRAINT tracker_wms_project_fk FOREIGN KEY (project_id) REFERENCES tracker_projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
