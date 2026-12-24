# Dash

Use Node.js 22.13+ and Python 3.11+. Install the frontend dependencies by running `npm ci` from inside the `frontend` directory, and the backend dependencies with `python -m pip install -r backend/requirements.txt` in the Python environment Dash uses. A virtual environment at `backend/.venv` is picked up automatically; otherwise set `DASH_PYTHON` to the interpreter.

Do not run `npm install --prefix frontend`. With `--prefix` and no package arguments, npm installs the repository root as a dependency of the frontend, adding `"unique-engineers-dash": "file:.."` to `frontend/package.json` and rewriting the lockfile.

Dash stores projects, trackers, weekly targets, productivity, documents, and workbook archives in Supabase PostgreSQL. Set the private connection URL as `SUPABASE_DB_URL` in `backend/.env` or the server environment. The schema defaults to `dash_live` and can be set with `DASH_SUPABASE_SCHEMA`. Keep the connection URL on the server.

Start both services with `npm run dev` and open http://127.0.0.1:3000. Use `npm run build` and `npm start` to run the production build locally. Run `npm run db:check` to verify the Supabase workspace connection.

- `frontend/app` holds the page and API entry points. Feature screens live in `frontend/sidebar`.
- `backend` runs the Python API and manages Supabase reads, writes, and transactions.
- `Database/supabase.sql` defines the Supabase workspace schema.

Use **Delete project** from a project card or **Project details**. Confirmation deletes the project, its registers, and archived workbooks together. Productivity entries keep their historical project names.

## Drawing revision storage

Set `SUPABASE_URL` and a server-only `SUPABASE_STORAGE_SECRET_KEY` in the Python backend environment. The URL must be for the same project as the database connection. The backend uses the existing project access checks and creates the private `dash-drawing-files` bucket on the first upload if needed. Keep the Storage key out of frontend settings and Git.

Open **Drawing files** on a saved Design tracker row. Each upload gets its own revision entry. DWG, DXF, RVT, and PDF are accepted up to 50 MB, subject to the project's Storage limits. DWG, DXF, and PDF can be previewed in Dash. All supported formats can be downloaded as originals.
