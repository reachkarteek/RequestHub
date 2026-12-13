/**
 * Contract drift check (T139): every path+method in contracts/openapi.yaml must have a matching
 * Nest route and vice versa. Static scan of @Controller/@Get/@Post/... decorators — no app boot.
 *
 *   npm run check:contract
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parse } from 'yaml';

const ROOT = resolve(__dirname, '..');
const SPEC = join(ROOT, 'specs/001-service-request-portal/contracts/openapi.yaml');
const SRC = join(ROOT, 'backend/src');
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

const norm = (path: string) =>
  ('/' + path)
    .replace(/\/+/g, '/')
    .replace(/:(\w+)/g, '{$1}')
    .replace(/\/$/, '') || '/';

/** Collapses parameter names so `{id}` and `{ticketId}` compare equal. */
const shape = (key: string) => key.replace(/\{\w+\}/g, '{}');

function codeRoutes(): Map<string, string> {
  const routes = new Map<string, string>();
  const decorator = /@(Controller|Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)')?[^)]*\)/g;
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8');
    let prefix: string | null = null;
    for (const m of text.matchAll(decorator)) {
      const [, kind, arg = ''] = m;
      if (kind === 'Controller') {
        prefix = arg;
        continue;
      }
      if (prefix === null) continue;
      const key = `${kind.toUpperCase()} ${norm(`${prefix}/${arg}`)}`;
      routes.set(shape(key), `${key}  (${file.slice(ROOT.length + 1)})`);
    }
  }
  return routes;
}

function contractRoutes(): Map<string, string> {
  const doc = parse(readFileSync(SPEC, 'utf8')) as { paths: Record<string, Record<string, unknown>> };
  const routes = new Map<string, string>();
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const m of METHODS) if (item[m]) routes.set(shape(`${m.toUpperCase()} ${path}`), `${m.toUpperCase()} ${path}`);
  }
  return routes;
}

const code = codeRoutes();
const contract = contractRoutes();
const missingInCode = [...contract.keys()].filter((k) => !code.has(k)).map((k) => contract.get(k));
const missingInContract = [...code.keys()].filter((k) => !contract.has(k)).map((k) => code.get(k));

if (missingInCode.length || missingInContract.length) {
  if (missingInCode.length) console.error(`In contract but not implemented:\n  ${missingInCode.join('\n  ')}`);
  if (missingInContract.length) console.error(`Implemented but not in contract:\n  ${missingInContract.join('\n  ')}`);
  process.exit(1);
}
console.log(`Contract check passed: ${contract.size} operations match the implementation.`);
