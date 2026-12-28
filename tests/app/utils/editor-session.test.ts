import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  resolveActiveTabId,
  sameEditorSession,
  workbenchSessionFromTabs,
} from '@/app/utils/editor-session';

describe('workbenchSessionFromTabs', () => {
  it('maps paths and active path in tab order', () => {
    assert.deepEqual(
      workbenchSessionFromTabs(
        [
          { id: '1', path: 'a.md' },
          { id: '2', path: 'b.md' },
        ],
        '2',
      ),
      {
        paths: ['a.md', 'b.md'],
        activePath: 'b.md',
      },
    );
  });

  it('uses null activePath when empty or id missing', () => {
    assert.deepEqual(workbenchSessionFromTabs([], null), {
      paths: [],
      activePath: null,
    });
    assert.deepEqual(
      workbenchSessionFromTabs([{ id: '1', path: 'a.md' }], 'missing'),
      {
        paths: ['a.md'],
        activePath: null,
      },
    );
  });

  it('omits untitled tabs from persisted paths', () => {
    assert.deepEqual(
      workbenchSessionFromTabs(
        [
          { id: '1', path: null },
          { id: '2', path: 'a.md' },
        ],
        '1',
      ),
      {
        paths: ['a.md'],
        activePath: null,
      },
    );
  });
});

describe('resolveActiveTabId', () => {
  it('prefers matching active path, else first tab', () => {
    const tabs = [
      { id: '1', path: 'a.md' },
      { id: '2', path: 'b.md' },
    ];
    assert.equal(resolveActiveTabId(tabs, 'b.md'), '2');
    assert.equal(resolveActiveTabId(tabs, 'missing.md'), '1');
    assert.equal(resolveActiveTabId([], 'a.md'), null);
  });
});

describe('sameEditorSession', () => {
  it('compares ordered paths and activePath', () => {
    assert.equal(
      sameEditorSession(
        { paths: ['a.md', 'b.md'], activePath: 'b.md' },
        { paths: ['a.md', 'b.md'], activePath: 'b.md' },
      ),
      true,
    );
    assert.equal(
      sameEditorSession(
        { paths: ['a.md', 'b.md'], activePath: 'a.md' },
        { paths: ['a.md', 'b.md'], activePath: 'b.md' },
      ),
      false,
    );
    assert.equal(
      sameEditorSession(
        { paths: ['a.md', 'b.md'], activePath: null },
        { paths: ['b.md', 'a.md'], activePath: null },
      ),
      false,
    );
  });
});
