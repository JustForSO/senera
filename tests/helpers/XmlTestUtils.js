import assert from "node:assert/strict";

import { parseXmlDocument } from "../../src/index.js";

export function asArray(value) {
  if (value === undefined || value === null) {
    return [];
  }

  return Array.isArray(value) ? value : [value];
}

export function parseXmlRoot(xml, rootName, options = {}) {
  const parsed = parseXmlDocument(xml, {
    projectRoot: options.projectRoot ?? process.cwd()
  });
  assert.equal(parsed.ok, true, `Expected valid XML root <${rootName}>.`);
  const root = parsed.value.document[rootName];
  assert.ok(root, `Expected XML root <${rootName}>.`);
  return root;
}
