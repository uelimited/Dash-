# Run Dash locally

Use Node.js 22.13+ and Python 3.11+. Run `npm ci` from inside the `frontend` directory, then `npm run dev` from the repository root and open http://127.0.0.1:3000. Use `npm ci` rather than `npm install --prefix frontend`, which rewrites `frontend/package.json` by installing the repository root as a dependency.

Configure the private server-side `SUPABASE_DB_URL` and optionally `DASH_SUPABASE_SCHEMA` (defaults to `dash_live`). The deployed backend uses Supabase for persistence.

Dash accepts local requests without sign-in. A network deployment requires access control before exposing project records.
