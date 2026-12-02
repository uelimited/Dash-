# Backend trackers

Each tracker (TDS, Requirement, WMS, …) gets its own module here: its database schema, validation and save/load logic.

- `common.ts` – transaction, project row and error helpers shared by every tracker.
- `xlsx.mjs` – minimal Excel reader used by the `import-excel.mjs` scripts.
- `tds/` – TDS (MAS) tracker. Import: `npm run tracker:tds:import -- "<file.xlsx>" --project "<code>"`.
- `procurement/` – Procurement & Delivery tracker (lot-wise deliveries, TDS status read live by Document No.).
  Import: `npm run tracker:procurement:import -- "<file.xlsx>" --project "<code>" [--replace] [--dry-run]`.
