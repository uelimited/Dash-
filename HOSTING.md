# Run Dash locally

Use Node.js 22.13+ and Python 3.11+. Run `npm install --prefix frontend`, then `npm run dev` and open http://127.0.0.1:3000.

SQLite data is stored in `Database/dash.sqlite` by default. Set `DASH_SQLITE_PATH` to use another local file. The container stores it in `/app/data/dash.sqlite` on its data volume.

Dash accepts local requests without sign-in. A network deployment requires access control before exposing project records.
