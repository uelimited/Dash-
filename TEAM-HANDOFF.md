# Dash team project

Dash is Unique Engineers' project tracker: overview, TDS, procurement, design,
site stock, monthly work planning and productivity.

Frontend: Next.js/React in frontend. Backend: Node.js modules in backend, served
through Next.js API routes. Database: SQLite (`backend/dash.sqlite`). Authentication and EmailJS are removed;
local users can view and edit records without signing in.

Keep page components separate. Preserve existing project records, history and
original due dates. Share source through a private repository; do not share .env
files, database copies or logs.

Run npm run dev and open http://localhost:3000 on this computer.
