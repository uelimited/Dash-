// Brings saved WMS rows up to the current status list. Safe to run repeatedly.
// Run by backend/mysql/setup.mjs. (The app also reads these old values as the new ones until this has run.)
const LEGACY={'Submitted':'Under Review','Prepared':'Pending','Under Revision':'Under Review','Revise & Resubmit':'Review & Resubmit'};
export default async function migrate(connection){
  const [table]=await connection.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='tracker_wms_items'");
  if(!table.length)return;
  for(const [from,to] of Object.entries(LEGACY)){
    await connection.query('UPDATE tracker_wms_items SET status=? WHERE status=?',[to,from]);
    await connection.query('UPDATE tracker_wms_items SET review_status=? WHERE review_status=?',[to,from]);
  }
}
