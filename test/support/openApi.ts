import { readFileSync } from 'node:fs';

const document: unknown = JSON.parse(readFileSync(new URL('../fixtures/openapi.json', import.meta.url), 'utf8'));

/** A response example of the API's own OpenAPI document (test/fixtures/openapi.json, refreshed by scripts/refresh-openapi.js). */
export function example(method: string, path: string, status: number): Record<string, unknown> {
  // A copy: a test that changes its example must not change it for the tests after it.
  return structuredClone(read(method, path, status, ['example'])) as Record<string, unknown>;
}

/** The known values of a nullable text field in the objects of a response's list, from the schema of the same document. */
export function knownValues(method: string, path: string, status: number, list: string, field: string): unknown {
  return read(method, path, status, ['schema', 'properties', list, 'items', 'properties', field, 'anyOf', '0', 'enum']);
}

function read(method: string, path: string, status: number, keys: readonly string[]): unknown {
  let node: unknown = document;
  for (const key of ['paths', path, method.toLowerCase(), 'responses', String(status), 'content', 'application/json', ...keys]) {
    if (typeof node !== 'object' || node === null || !(key in node)) throw new Error(`Nothing for ${method} ${path} ${status} (missing ${key})`);
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}
