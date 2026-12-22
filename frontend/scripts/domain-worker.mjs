// Long-lived domain worker.
//
// The Python backend starts this process once and sends it one JSON request per line on stdin.
// Each reply is one JSON line on stdout: {id, result} | {id, status, error} | {id, fatal}.
// Keeping the process alive avoids paying Node start-up, TypeScript loading and module
// evaluation on every request. stdout is reserved for the protocol: log to stderr only.
//
// Run with --once to keep the previous behaviour (read one request from stdin, write one reply).
import { register } from 'node:module';
import { createInterface } from 'node:readline';

register('./domain-loader.mjs', import.meta.url);

const modules = {
  rowEdits: () => import('../lib/row-edits.ts'),
  workspace: () => import('../lib/domain/workspace.ts'),
  trackers: () => import('../sidebar/trackers/server/shivam-trackers.ts'),
  workbook: () => import('../lib/domain/workbook.ts'),
};

async function run(request) {
  const { RowEditError } = await modules.rowEdits();
  try {
    let result;
    if (request.action === 'warmup') {
      // Load every domain module now so the first real request does not pay for it.
      await Promise.all([modules.workspace(), modules.trackers(), modules.workbook()]);
      result = true;
    } else if (request.action === 'workspace') {
      const { updateWorkspace } = await modules.workspace();
      result = updateWorkspace(request.saved, request.method, request.input);
    } else if (request.action === 'shivam-tracker') {
      const { shivamTracker } = await modules.trackers();
      result = shivamTracker(request.workspace, request.kind, request.projectId, request.method, request.input);
    } else if (request.action === 'workbook') {
      const { prepareWorkbook } = await modules.workbook();
      result = await prepareWorkbook(request);
    } else {
      throw new Error('Unknown domain operation.');
    }
    return { result };
  } catch (error) {
    if (!(error instanceof RowEditError)) throw error;
    return { status: error.status, error: error.message };
  }
}

if (process.argv.includes('--once')) {
  try {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    process.stdout.write(JSON.stringify(await run(JSON.parse(Buffer.concat(chunks).toString('utf8')))));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
} else {
  // Requests are handled one at a time, in order. The Python side runs several workers for concurrency.
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let id = null;
    let reply;
    try {
      const message = JSON.parse(line);
      id = message.id;
      reply = { id, ...(await run(message.request)) };
    } catch (error) {
      console.error(error);
      reply = { id, fatal: error instanceof Error ? error.message : String(error) };
    }
    process.stdout.write(JSON.stringify(reply) + '\n');
  }
}
