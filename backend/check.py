from database import transaction


with transaction() as db:
    state = db.execute('SELECT version, initialized FROM dash_workspace WHERE id=1').fetchone()
    if not state or not state['initialized']:
        raise SystemExit('Supabase is connected, but the workspace is not initialized.')
    projects = db.execute('SELECT COUNT(*) AS total FROM dash_projects').fetchone()['total']
    print(f"Supabase workspace version {state['version']}, {projects} projects.")
