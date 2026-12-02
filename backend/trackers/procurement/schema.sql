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
  boq_qty VARCHAR(100) NOT NULL DEFAULT '',
  unit VARCHAR(30) NOT NULL DEFAULT '',
  tender_makes TEXT NOT NULL,
  final_make VARCHAR(200) NOT NULL DEFAULT '',
  vendor VARCHAR(200) NOT NULL DEFAULT '',
  lead_time_days SMALLINT UNSIGNED NULL,
  rfq_date DATE NULL,
  quotes_received SMALLINT UNSIGNED NULL,
  comparison_date DATE NULL,
  comparison_status ENUM('Under Preparation','Sent for Approval','Approved') NULL,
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
