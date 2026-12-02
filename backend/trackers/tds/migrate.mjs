// Brings an existing TDS database up to the current schema.sql. Safe to run repeatedly.
// Run by backend/mysql/setup.mjs (needs the MySQL root password, because it changes tables).
export default async function migrate(connection){
  const [columns]=await connection.query("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('tracker_tds_items','tracker_tds_revisions')");
  const has=(table,column)=>columns.some(r=>r.t===table&&r.c===column);

  // 1. Target / submission dates moved from the item to each revision (R0, R1, R2 …).
  if(!has('tracker_tds_revisions','target_date'))
    await connection.query('ALTER TABLE tracker_tds_revisions ADD COLUMN target_date DATE NULL AFTER revision, ADD COLUMN submission_date DATE NULL AFTER target_date');
  if(has('tracker_tds_items','target_date')){
    await connection.query("INSERT IGNORE INTO tracker_tds_revisions (item_id,revision,comment) SELECT id,0,'' FROM tracker_tds_items");
    await connection.query('UPDATE tracker_tds_revisions r JOIN tracker_tds_items i ON i.id=r.item_id SET r.target_date=COALESCE(r.target_date,i.target_date), r.submission_date=COALESCE(r.submission_date,i.submission_date) WHERE r.revision=0');
    await connection.query('ALTER TABLE tracker_tds_items DROP COLUMN target_date, DROP COLUMN submission_date');
  }
}
