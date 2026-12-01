# Dash

Run `npm install --prefix frontend` once, then `npm run dev` with Node.js 22.13 or newer. Open http://127.0.0.1:3000. Use `npm run build` and `npm start` to run the production build locally.

Dash stores projects, registers, productivity and workbook archives in `backend/dash.sqlite`. `DASH_SQLITE_PATH` can point to a different SQLite file. The database is created on first use. An empty database offers the existing setup choices. Run `npm run db:check` after starting the app to check the file. Stop Dash before copying the database for a backup.

Use **Delete project** from a project card or from **Project details**. Confirmation deletes the project, its registers and archived workbooks together. Productivity entries keep their historical project names.

Dash runs on this computer without sign-in. The old MySQL tools in `backend/mysql` are retained for reference and do not run with the app.
