---
name: test-before-reporting
description: Use whenever the user asks for new code or any change to the Dash project (frontend, backend, tables, imports, UI). Requires testing the change, fixing any problems found, and only then reporting to the user.
---

# Test, fix, then report

Every time the user asks for a code change or new feature, do NOT report "done" until you have tested it.

## Steps

1. **Make the change** as requested. Keep the default table formats and existing records unchanged unless the user asked otherwise.
2. **Type-check**: from `frontend`, run `npx tsc --noEmit`. Fix every error.
3. **Build check** (for larger changes): run `npm run build` in `frontend`. Fix failures.
4. **Run it and look**: start the app with `npm run dev` (http://localhost:3000), open the affected page in the browser pane, and confirm:
   - the page loads with no console errors,
   - the changed behaviour works (click through it),
   - nothing else on that page changed (table columns, rows, formats stay the default).
   For backend changes, call the affected API route and check the response.
5. **If anything fails**: fix it, then repeat steps 2-4 until everything passes.
6. **Report** to the user (in the language they used, Hindi or English), briefly:
   - what was changed,
   - what was tested and the result,
   - anything that could not be tested, and why. Never claim a test passed that was not run.

Stop only the dev server you started yourself.
