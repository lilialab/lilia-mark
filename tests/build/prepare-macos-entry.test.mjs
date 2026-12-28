import assert from 'node:assert/strict';
import { test } from 'node:test';

import { prepareEntry } from '../../scripts/prepare-macos-entry.mjs';

const script = '<script src="main-Q_l-2.js" type="module"></script>';
const link = '<link rel="stylesheet" href="styles-cH_2.css">';
const html = `<html><head>${link}</head><body><app-root></app-root>${script}</body></html>`;

test('the only main module keeps its URL and is scheduled before the first paint', () => {
  const output = prepareEntry(html, (path) => {
    assert.equal(path, 'styles-cH_2.css');
    return 'html{color:red}';
  });
  assert.equal(output.match(/main-Q_l-2\.js/g)?.length, 1);
  assert.ok(output.includes('<style>html{color:red}</style>'));
  assert.ok(
    output.includes('<script blocking="render" src="main-Q_l-2.js" type="module"></script></head>'),
  );
  assert.ok(output.includes('<body><app-root></app-root></body>'));
});

test('unsafe inline CSS stays external', () => {
  assert.ok(prepareEntry(html, () => '/* </STYLE> */').includes(link));
});

test('rejects changed or duplicate Angular entries instead of shipping a broken launch', () => {
  for (const input of [html.replace(script, ''), html + script, html.replace('</head>', '')]) {
    assert.throws(() => prepareEntry(input, () => ''), /Unexpected Angular entry/);
  }
});
