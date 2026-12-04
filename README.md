# Dash

## Structure

- `frontend/app`: Next.js pages and the thin `/api/workspace` HTTP route.
- `frontend/components/pages`: one component per page; Overview is home.
- `frontend/components`: cards, charts, register tables and editors.
- `frontend/lib`: shared types, validation, calculations and API client.
- `backend/database`: SQLite storage (`database.mjs`), the table definitions (`schema.sql`), setup/check and the
  one-time MySQL import.
- `backend/data/dash.sqlite`: the data itself. It is committed to Git, so a pull brings every project and tracker row.
- `backend/mysql`: old MySQL settings, used only by `npm run db:import-mysql` and by sign-in when it is turned on.
- Other files in `backend`: retained inactive Python/SQLite implementation.
- `archive`: recovery copies of earlier app files.

## Run locally

Run `npm run dev` from Dash. It needs Node.js 22.13 or newer (SQLite is built into Node); there is no database
server to install or start.
Open http://localhost:3000. Both development and production scripts bind to
127.0.0.1: this deployment is local-only. Visitors are read-only; the approved administrator signs in with email OTP.
Build with `npm run build`; run the built app with `npm start`.

For a fresh installation, run `npm install --prefix frontend` and
`npm install --prefix backend`, then `npm run dev`. The data arrives with the
repository in `backend/data/dash.sqlite`; `npm run db:setup` lists what it holds.
Viewing needs no settings file. To edit locally, put `AUTH_DISABLED=true` in
`backend/auth/.env`. If an older copy of that file says `AUTH_ORIGIN=http://localhost:3001`,
change it to `http://localhost:3000`, or the app refuses every request and shows no data.
Do not commit `.env` files.

## Sharing data through Git

All projects, registers and tracker rows live in one file, `backend/data/dash.sqlite`.
To share your changes, commit and push that file with the code. Whoever pulls gets the
same projects and data; the running app reads the new file on its next request, so
there is no need to restart it.

Git cannot merge two different copies of the database. Let one person make the edits
and push; everyone else only pulls. If two people did edit, keep one copy
(`git checkout --theirs backend/data/dash.sqlite` or `--ours`) and enter the other
person's changes again. Browsing the app never changes the file, so viewers' pulls
stay clean.

Every pushed commit is a backup: `git checkout <commit> -- backend/data/dash.sqlite`
restores the data as it was then. The repository holds client and contract data, so
keep it private.

## Storage and migration

The app reads and saves through SQLite (`node:sqlite`, built into Node.js), in
`backend/data/dash.sqlite`. No Prisma runtime is used. The database is opened on the
server, never in browser code, and only for the moment each request needs it.
It replaced MySQL in December 2026: `npm run db:import-mysql` copied every table and
checked each value. Tracker tables (`tracker_*`) are described in `backend/database/schema.sql`.

- `dash_projects`: project identity, display order and JSON metadata.
- `dash_records`: material, design, history and other register rows. JSON retains
  every existing field, including revision history, source markers and notes.
  TDS and procurement share rows with `register_name = 'items'`.
- `dash_workspace`: initialization state and the shared change version.

The first visit prompts to move the current browser's saved workspace into the
empty database. Use the same browser and http://localhost:3000 address used for
editing. The old localStorage copy is preserved, and the import screen can
download it. If no browser copy exists, the included project registers can be
used explicitly. Initialization cannot overwrite an already initialized database.
After import, localStorage is never used as the active store. Deleting projects
or records does not cause them to be reseeded on reload.

All writes use a database transaction. Field checks prevent stale row edits;
workspace versions prevent stale whole-project saves/deletes. Saves update the
current view immediately. Other visible tabs check the database every 5 seconds and on
focus; this is polling, not a WebSocket push connection. Connection errors are
shown without falling back to browser-only saves.

## Check the connection

Run `npm run db:check`. It prints the row count of every table, then runs SQLite's
integrity and foreign-key checks. With the app running,
`node backend/database/integration-check.mjs` tests API saving, conflicts and
deletion with a temporary project, then removes only its own test project (it still
raises the workspace version, so run it on a copy or restore the file afterwards).

Any SQLite tool (for example DB Browser for SQLite) can open `backend/data/dash.sqlite`.
Close it before using the app. For example:

```sql
SELECT name, code FROM dash_projects;
SELECT project_id, register_name, COUNT(*) AS records
FROM dash_records GROUP BY project_id, register_name;
```

Git history is the backup of the database (see above). The retained browser copy is
the pre-migration snapshot, not a backup of subsequent database edits.

Admin authentication is implemented. Microsoft 365 sender authorization must be completed before real OTP login. See backend/auth/SETUP.md. Keep the default loopback-only server binding until network hosting is configured.


## Current access

Admin authentication was removed at the user’s request. All visitors to this local app can add, edit and delete records. SQLite (`backend/data/dash.sqlite`) is the active storage. Login redirects to home and auth endpoints are disabled. Retained backend/auth files and dash_auth_* tables are inactive; previous authentication setup instructions no longer apply. The server remains bound to this computer.
