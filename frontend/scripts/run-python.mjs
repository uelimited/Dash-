import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const windows = process.platform === 'win32';
const localPython = fileURLToPath(new URL(windows ? '../../backend/.venv/Scripts/python.exe' : '../../backend/.venv/bin/python', import.meta.url));
export const python = process.env.DASH_PYTHON || (existsSync(localPython) ? localPython : windows ? 'python' : 'python3');

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const child = spawn(python, process.argv.slice(2), { stdio: 'inherit', windowsHide: true });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
}
