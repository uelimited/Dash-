import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const frontend = fileURLToPath(new URL('../', import.meta.url));
// Transpiled output is cached on disk (keyed by source + TypeScript version), so a restarted worker
// skips the compile step. node_modules/.cache is git-ignored.
const cacheDir = path.join(frontend, 'node_modules/.cache/dash-domain');
try { mkdirSync(cacheDir, { recursive: true }); } catch { /* caching is optional */ }

function transpile(fileName) {
  const source = readFileSync(fileName, 'utf8');
  const key = createHash('sha1').update(ts.version).update('\0').update(fileName).update('\0').update(source).digest('hex');
  const cached = path.join(cacheDir, key + '.js');
  try { return readFileSync(cached, 'utf8'); } catch { /* not cached yet */ }
  const output = ts.transpileModule(source, {
    fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  try { writeFileSync(cached, output); } catch { /* caching is optional */ }
  return output;
}

export function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/') || specifier.startsWith('.')) {
    const target = specifier.startsWith('@/')
      ? path.join(frontend, specifier.slice(2))
      : fileURLToPath(new URL(specifier, context.parentURL));
    for (const candidate of [target, `${target}.ts`, `${target}.tsx`]) {
      if (!existsSync(candidate) || !statSync(candidate).isFile()) continue;
      if (candidate.endsWith('.json')) {
        return { url: pathToFileURL(candidate).href, format: 'json', importAttributes: { type: 'json' }, shortCircuit: true };
      }
      if (/\.tsx?$/.test(candidate)) {
        return { url: pathToFileURL(candidate).href, format: 'module', shortCircuit: true };
      }
    }
  }
  return nextResolve(specifier, context);
}

export function load(url, context, nextLoad) {
  if (/\.tsx?$/.test(url) && url.startsWith('file:')) {
    return { format: 'module', source: transpile(fileURLToPath(url)), shortCircuit: true };
  }
  return nextLoad(url, context);
}
