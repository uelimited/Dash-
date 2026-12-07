# Dash

Run `npm install --prefix frontend` once, then `npm run dev` with Node.js 22.13+ and Python 3.11+. Open http://127.0.0.1:3000. Use `npm run build` and `npm start` to run the production build locally.

Dash stores projects, registers, productivity and workbook archives in `Database/dash.sqlite`. `DASH_SQLITE_PATH` can point to a different SQLite file. The database is created on first use. An empty database offers the existing setup choices. Run `npm run db:check` after starting the app to check the file. Stop Dash before copying the database for a backup.

Use **Delete project** from a project card or from **Project details**. Confirmation deletes the project, its registers and archived workbooks together. Productivity entries keep their historical project names.

Dash runs on this computer without sign-in.

- `frontend/app` contains each screen in its route's `page.tsx` and the API routes. Reusable UI lives in `frontend/components`.
- `backend` runs the Python API and owns all SQLite reads, writes and transactions. The API reuses frontend register rules and Excel parsing for compatibility. `npm run dev` and `npm start` launch both services.
- `Database` contains the database schemas and the local `dash.sqlite` file.

To move Dash to Supabase, use a server-side Postgres connection string from the Supabase Connect panel. Use the Session pooler on IPv4. Save the full URL as `SUPABASE_DB_URL` in the ignored `backend/.env` file. Keep the SQLite database as the source until the copy has been verified.

1. Install `python -m pip install -r backend/requirements.txt` in the Python environment Dash uses.
2. Stop Dash and run `npm run supabase:migrate -- --apply`, then `npm run supabase:migrate -- --verify`.
3. Set `DASH_STORAGE=supabase` in `backend/.env`, start Dash, and run `npm run db:check`.

The migration copies the SQLite tables into the private `dash_live` schema by default and refuses to overwrite existing, different data. Keep the Supabase connection string server-side. The publishable key is only for the connection check.
