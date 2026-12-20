// Tiny Jest-style expect() on top of node:assert (Node's built-in test runner is used
// because Jest's sandbox conflicts with the MongoDB 7 driver).
const assert = require('node:assert/strict');

function expect(actual) {
  return {
    toBe: (v) => assert.strictEqual(actual, v),
    toBeDefined: () => assert.notStrictEqual(actual, undefined),
    toBeUndefined: () => assert.strictEqual(actual, undefined),
    toBeGreaterThan: (v) => assert.ok(actual > v, `${actual} > ${v}`),
    toBeGreaterThanOrEqual: (v) => assert.ok(actual >= v, `${actual} >= ${v}`),
    toBeLessThan: (v) => assert.ok(actual < v, `${actual} < ${v}`),
    toBeLessThanOrEqual: (v) => assert.ok(actual <= v, `${actual} <= ${v}`),
    toMatch: (re) => assert.match(actual, re),
    rejects: { toThrow: (re) => assert.rejects(actual, re) },
  };
}
module.exports = { expect };
