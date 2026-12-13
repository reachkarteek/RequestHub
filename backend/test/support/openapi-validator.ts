import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import { parse } from 'yaml';

type Json = Record<string, any>;
const SPEC = resolve(__dirname, '../../../specs/001-service-request-portal/contracts/openapi.yaml');
const doc: Json = parse(readFileSync(SPEC, 'utf8'));

const ajv = new Ajv2020({ strict: false, allErrors: true, validateSchema: false });
addFormats(ajv);
ajv.addFormat('binary', true);
ajv.addKeyword('example');
ajv.addSchema(doc, 'openapi');

const deref = (obj: Json): Json => {
  if (obj?.$ref) {
    const path = (obj.$ref as string).replace(/^#\//, '').split('/');
    return deref(path.reduce((o: Json, k) => o[k], doc));
  }
  return obj;
};

const rewriteRefs = (s: unknown): unknown => {
  if (Array.isArray(s)) return s.map(rewriteRefs);
  if (s && typeof s === 'object') {
    return Object.fromEntries(
      Object.entries(s).map(([k, v]) => [k, k === '$ref' && typeof v === 'string' ? `openapi${v}` : rewriteRefs(v)]),
    );
  }
  return s;
};

export function operation(method: string, path: string): Json {
  const op = doc.paths?.[path]?.[method.toLowerCase()];
  if (!op) throw new Error(`Operation ${method} ${path} not in contract`);
  return op;
}

/** All path+method pairs declared in the contract. */
export function contractOperations(): { method: string; path: string; op: Json }[] {
  const out: { method: string; path: string; op: Json }[] = [];
  for (const [path, item] of Object.entries<Json>(doc.paths)) {
    for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
      if (item[m]) out.push({ method: m.toUpperCase(), path, op: item[m] });
    }
  }
  return out;
}

/**
 * Asserts that a supertest response matches the contract: status is declared for the
 * operation and the body validates against the declared schema (if any).
 */
export function expectContract(
  method: string,
  path: string,
  res: { status: number; body: unknown; headers: Record<string, string> },
): void {
  const op = operation(method, path);
  const declared = op.responses?.[String(res.status)];
  if (!declared) {
    throw new Error(
      `${method} ${path} returned ${res.status}, not declared in contract. Body: ${JSON.stringify(res.body)}`,
    );
  }
  const response = deref(declared);
  const content = response.content ?? {};
  const media = Object.keys(content).find((k) => k.includes('json'));
  if (!media || !content[media].schema) return;
  const schema = rewriteRefs(content[media].schema) as Json;
  const validate = ajv.compile(schema);
  if (!validate(res.body)) {
    throw new Error(
      `${method} ${path} ${res.status} body violates contract: ${ajv.errorsText(validate.errors)}\n` +
        JSON.stringify(res.body, null, 2).slice(0, 2000),
    );
  }
}
