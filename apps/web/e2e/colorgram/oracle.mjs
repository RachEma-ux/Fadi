import assert from 'node:assert/strict';

// L'appelant fournit deux captures JSON indépendantes et des remplacements autorisés explicites.
export function verifyDelta(before, measured, changes) {
  const expected = structuredClone(before);
  for (const [path, value] of changes) {
    const keys = path.split('.');
    const last = keys.pop();
    const parent = keys.reduce((obj, key) => obj[key], expected);
    assert.ok(Object.hasOwn(parent, last), path);
    parent[last] = value;
  }
  assert.deepStrictEqual(measured, expected);
}
