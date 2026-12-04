-- Dash database structure: exported from the live MySQL database. Structure only, no data.
-- Exported 2026-12-04 from MySQL 8.4.9: 10 tables, 0 views, 0 triggers, 0 routines.
-- Regenerate with: npm run db:schema
-- Safe on an empty database: tables use CREATE TABLE IF NOT EXISTS, so existing tables and data are never dropped.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS=0;

-- Table: dash_projects
CREATE TABLE IF NOT EXISTS `dash_projects` (
  `id` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `position` int unsigned NOT NULL,
  `name` varchar(250) COLLATE utf8mb4_unicode_ci NOT NULL,
  `code` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `details` json NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: dash_records
CREATE TABLE IF NOT EXISTS `dash_records` (
  `project_id` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `register_name` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id` varchar(191) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  `position` int unsigned NOT NULL,
  `record_data` json NOT NULL,
  PRIMARY KEY (`project_id`,`register_name`,`id`),
  CONSTRAINT `dash_records_project_fk` FOREIGN KEY (`project_id`) REFERENCES `dash_projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: dash_workspace
CREATE TABLE IF NOT EXISTS `dash_workspace` (
  `id` tinyint unsigned NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '0',
  `initialized` tinyint(1) NOT NULL DEFAULT '0',
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_drawing_items
CREATE TABLE IF NOT EXISTS `tracker_drawing_items` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `project_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `service` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(300) COLLATE utf8mb4_unicode_ci NOT NULL,
  `drawing_type` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `area` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lod_model` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ref_drawing_no` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `ref_rev` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `received_date` date DEFAULT NULL,
  `transmittal_in` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `lod_convert` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lod_submitted` date DEFAULT NULL,
  `lod_target` date DEFAULT NULL,
  `lod_status` enum('Approved','Approved with Comments','Review & Resubmit','Rejected') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `our_drawing_no` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `target_submission` date DEFAULT NULL,
  `r0_submitted` date DEFAULT NULL,
  `r0_transmittal` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `r0_returned` date DEFAULT NULL,
  `r0_status` enum('Approved','Approved with Comments','Review & Resubmit','Rejected') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `r1_submitted` date DEFAULT NULL,
  `r1_transmittal` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `r1_returned` date DEFAULT NULL,
  `r1_status` enum('Approved','Approved with Comments','Review & Resubmit','Rejected') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `r2_submitted` date DEFAULT NULL,
  `r2_transmittal` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `r2_returned` date DEFAULT NULL,
  `r2_status` enum('Approved','Approved with Comments','Review & Resubmit','Rejected') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `r3_submitted` date DEFAULT NULL,
  `r3_transmittal` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `r3_returned` date DEFAULT NULL,
  `r3_status` enum('Approved','Approved with Comments','Review & Resubmit','Rejected') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `issued_date` date DEFAULT NULL,
  `hard_copies` smallint unsigned DEFAULT NULL,
  `asbuilt_rev` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `asbuilt_date` date DEFAULT NULL,
  `asbuilt_status` enum('Submitted','Approved','Approved with Comments','Review & Resubmit') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `remarks` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '0',
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `tracker_drawing_order` (`project_id`,`position`),
  CONSTRAINT `tracker_drawing_project_fk` FOREIGN KEY (`project_id`) REFERENCES `tracker_projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_procurement_items
CREATE TABLE IF NOT EXISTS `tracker_procurement_items` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `project_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `s_no` smallint unsigned DEFAULT NULL,
  `service` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `document_no` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `installation_priority` enum('First Fix','Second Fix','Third Fix','Last Fix') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `priority` enum('A','B','C') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `boq_qty` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `unit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `tender_makes` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `final_make` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `vendor` varchar(200) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `lead_time_days` smallint unsigned DEFAULT NULL,
  `rfq_date` date DEFAULT NULL,
  `quotes_received` smallint unsigned DEFAULT NULL,
  `rfq_status` enum('Done','Pending') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `rfq_target_date` date DEFAULT NULL,
  `comparison_date` date DEFAULT NULL,
  `comparison_status` enum('Under Preparation','Sent for Approval','Approved') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `comparison_target_date` date DEFAULT NULL,
  `po_target_date` date DEFAULT NULL,
  `order_type` enum('PO','LOI') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `po_no` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `po_date` date DEFAULT NULL,
  `order_qty` decimal(14,3) DEFAULT NULL,
  `order_value` decimal(16,2) DEFAULT NULL,
  `indent_no` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `indent_date` date DEFAULT NULL,
  `indent_qty` decimal(14,3) DEFAULT NULL,
  `mfg_clearance_date` date DEFAULT NULL,
  `remarks` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '0',
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `tracker_procurement_document` (`project_id`,`document_no`),
  KEY `tracker_procurement_order` (`project_id`,`position`),
  CONSTRAINT `tracker_procurement_project_fk` FOREIGN KEY (`project_id`) REFERENCES `tracker_projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_procurement_lots
CREATE TABLE IF NOT EXISTS `tracker_procurement_lots` (
  `item_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lot` tinyint unsigned NOT NULL,
  `required_qty` decimal(14,3) DEFAULT NULL,
  `required_by` date DEFAULT NULL,
  `delivered_qty` decimal(14,3) DEFAULT NULL,
  `delivery_date` date DEFAULT NULL,
  `dc_no` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  PRIMARY KEY (`item_id`,`lot`),
  CONSTRAINT `tracker_procurement_lot_item_fk` FOREIGN KEY (`item_id`) REFERENCES `tracker_procurement_items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_projects
CREATE TABLE IF NOT EXISTS `tracker_projects` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `code` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name` varchar(250) COLLATE utf8mb4_unicode_ci NOT NULL,
  `created_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `tracker_projects_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_tds_items
CREATE TABLE IF NOT EXISTS `tracker_tds_items` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `project_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `s_no` smallint unsigned DEFAULT NULL,
  `service` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `document_no` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `description` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `quantity` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `unit` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `tender_makes` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `proposed_makes` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `installation_priority` enum('First Fix','Second Fix','Third Fix','Last Fix') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `priority` enum('A','B','C') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `lead_time_days` smallint unsigned DEFAULT NULL,
  `remarks` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '0',
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `tracker_tds_document` (`project_id`,`document_no`),
  KEY `tracker_tds_order` (`project_id`,`position`),
  CONSTRAINT `tracker_tds_project_fk` FOREIGN KEY (`project_id`) REFERENCES `tracker_projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_tds_revisions
CREATE TABLE IF NOT EXISTS `tracker_tds_revisions` (
  `item_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `revision` tinyint unsigned NOT NULL,
  `target_date` date DEFAULT NULL,
  `submission_date` date DEFAULT NULL,
  `status` enum('Approved','Approved with Comments','Review & Resubmit','Rejected','Under Review') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `reply_date` date DEFAULT NULL,
  `comment` text COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`item_id`,`revision`),
  CONSTRAINT `tracker_tds_revision_item_fk` FOREIGN KEY (`item_id`) REFERENCES `tracker_tds_items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Table: tracker_wms_items
CREATE TABLE IF NOT EXISTS `tracker_wms_items` (
  `id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `project_id` char(36) COLLATE utf8mb4_unicode_ci NOT NULL,
  `position` int unsigned NOT NULL,
  `discipline` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `title` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `document_no` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `priority` enum('P1','P2','P3') COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `critical` tinyint(1) NOT NULL DEFAULT '0',
  `status` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'Pending',
  `target_date` date DEFAULT NULL,
  `submission_date` date DEFAULT NULL,
  `review_status` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `approved_rev` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `approved_date` date DEFAULT NULL,
  `consultant_comments` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `remarks` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `version` int unsigned NOT NULL DEFAULT '0',
  `updated_at` timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `tracker_wms_document` (`project_id`,`document_no`),
  KEY `tracker_wms_order` (`project_id`,`position`),
  CONSTRAINT `tracker_wms_project_fk` FOREIGN KEY (`project_id`) REFERENCES `tracker_projects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS=1;
