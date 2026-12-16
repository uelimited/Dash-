import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const frontend = fileURLToPath(new URL('../', import.meta.url));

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
    const fileName = fileURLToPath(url);
    const source = ts.transpileModule(readFileSync(fileName, 'utf8'), {
      fileName, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    }).outputText;
    return { format: 'module', source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
