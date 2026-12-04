# Backend trackers

Each tracker (TDS, Procurement, Drawing, WMS) gets its own module here: its validation and save/load logic.

**Tables:** every table (Dash workspace and all trackers) is defined in one file, `backend/mysql/schema.sql`.
After pulling, run `npm run db:setup` once to create any new tables (it asks for the MySQL root password;
existing data is kept). A change to an existing table goes in a `migrate.mjs` next to that tracker (see `tds/migrate.mjs`).

- `common.ts` – transaction, project row and error helpers shared by every tracker.
- `xlsx.mjs` – minimal Excel reader used by the `import-excel.mjs` scripts.
- `material-sync.ts` – TDS and Procurement hold the same materials. Adding, editing or deleting a material in one
  does the same in the other (matched by Document No., in the same transaction). Drawing and WMS are separate.
- `material-reconcile.mjs` – one-off: copies materials missing from either side and puts both in the same order.
  `npm run tracker:materials:sync -- --project "<code>" [--dry-run]`.
- `tds/` – TDS (MAS) tracker. Import: `npm run tracker:tds:import -- "<file.xlsx>" --project "<code>"`.
- `procurement/` – Procurement & Delivery tracker (lot-wise deliveries, TDS status read live by Document No.).
  Import: `npm run tracker:procurement:import -- "<file.xlsx>" --project "<code>" [--replace] [--dry-run]`.
- `flat-repository.ts`, `flat-import.mjs` – shared code for one-row-per-item trackers:
  - `drawing/` – Drawing tracker. Import: `npm run tracker:drawing:import -- "<file.xlsx>" --project "<code>"`.
  - `wms/` – WMS tracker. Import: `npm run tracker:wms:import -- "<file.xlsx>" --project "<code>"`.
