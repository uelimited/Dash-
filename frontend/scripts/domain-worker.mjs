import { register } from 'node:module';

register('./domain-loader.mjs', import.meta.url);

try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const request = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const { RowEditError } = await import('../lib/row-edits.ts');
  try {
    let result;
    if (request.action === 'workspace') {
      const { updateWorkspace } = await import('../lib/domain/workspace.ts');
      result = updateWorkspace(request.saved, request.method, request.input);
    } else if (request.action === 'shivam-tracker') {
      const { shivamTracker } = await import('../sidebar/trackers/server/shivam-trackers.ts');
      result = shivamTracker(request.workspace, request.kind, request.projectId, request.method, request.input);
    } else if (request.action === 'workbook') {
      const { prepareWorkbook } = await import('../lib/domain/workbook.ts');
      result = await prepareWorkbook(request);
    } else {
      throw new Error('Unknown domain operation.');
    }
    process.stdout.write(JSON.stringify({ result }));
  } catch (error) {
    if (!(error instanceof RowEditError)) throw error;
    process.stdout.write(JSON.stringify({ status: error.status, error: error.message }));
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
