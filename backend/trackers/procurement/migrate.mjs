// Brings an existing procurement database up to the current schema.sql. Safe to run repeatedly.
// Run by backend/mysql/setup.mjs (needs the MySQL root password, because it changes tables).
export default async function migrate(connection){
  const [columns]=await connection.query("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tracker_procurement_items'");
  if(!columns.length)return;
  const has=column=>columns.some(r=>r.c===column);
  const alter=clause=>connection.query(`ALTER TABLE tracker_procurement_items ${clause}`);

  // RFQ status (Done / Pending) and target dates for RFQ and comparison. One at a time, in this order,
  // so each AFTER points at a column that already exists.
  if(!has('rfq_status'))await alter("ADD COLUMN rfq_status ENUM('Done','Pending') NULL AFTER quotes_received");
  if(!has('rfq_target_date'))await alter('ADD COLUMN rfq_target_date DATE NULL AFTER rfq_status');
  if(!has('comparison_target_date'))await alter('ADD COLUMN comparison_target_date DATE NULL AFTER comparison_status');

  // Priority (A / B / C) is shared with the TDS tracker: add it, then copy each material's TDS priority across.
  if(!has('priority')){
    await alter("ADD COLUMN priority ENUM('A','B','C') NULL AFTER installation_priority");
    const [tds]=await connection.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tracker_tds_items'");
    if(tds.length)await connection.query('UPDATE tracker_procurement_items p JOIN tracker_tds_items t ON t.project_id=p.project_id AND t.document_no=p.document_no SET p.priority=t.priority WHERE p.priority IS NULL');
  }
}
