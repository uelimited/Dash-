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
