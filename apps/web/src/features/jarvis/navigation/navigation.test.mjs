import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NAVIGATION_ROUTES,
  matchNavigationCommand,
  resolveNavigationIntent,
} from './navigationRegistry.js';

describe('Phase 5 JARVIS — Controlled Navigation Registry', () => {
  it('registers all 22 OpsPilot routes cleanly', () => {
    assert.equal(NAVIGATION_ROUTES.length, 22);
    for (const entry of NAVIGATION_ROUTES) {
      const resolved = resolveNavigationIntent({ route: entry.route });
      assert.ok(resolved, `route ${entry.route} should resolve`);
      assert.equal(resolved.route, entry.route);
    }
  });

  it('allows safe string query parameters and strips unsafe keys', () => {
    const res = resolveNavigationIntent({
      route: '/issues',
      query: { status: 'todo', priority: 'high', 'bad key!': 'x', num: 123 },
    });
    assert.equal(res.target, '/issues?status=todo&priority=high');
  });

  it('rejects XSS, external URLs, protocol-relative URLs, path traversal, and unknown routes', () => {
    assert.equal(resolveNavigationIntent({ route: 'javascript:alert(1)' }), null);
    assert.equal(resolveNavigationIntent({ route: 'https://evil.example/phish' }), null);
    assert.equal(resolveNavigationIntent({ route: '//evil.example' }), null);
    assert.equal(resolveNavigationIntent({ route: '/projects/../admin' }), null);
    assert.equal(resolveNavigationIntent({ route: '/does-not-exist' }), null);
    assert.equal(resolveNavigationIntent(null), null);
  });

  it('matches natural-language navigation commands accurately', () => {
    assert.equal(matchNavigationCommand('Navigate to the sprint board')?.route, '/board');
    assert.equal(matchNavigationCommand('Open GitHub Intelligence')?.route, '/github');
    assert.equal(matchNavigationCommand('Go to incidents')?.route, '/incidents');
    assert.equal(matchNavigationCommand('Go to dev workforce')?.route, '/coder');
    assert.equal(matchNavigationCommand('Open workforce section')?.route, '/coder');
    assert.equal(matchNavigationCommand('Go to dev')?.route, '/coder');
    assert.equal(matchNavigationCommand('Open team')?.route, '/team');
    assert.equal(matchNavigationCommand('Go to development'), null);
    assert.equal(matchNavigationCommand('What is the weather today?'), null);
    assert.equal(
      matchNavigationCommand('Analyze my active projects, unresolved bugs, sprint progress, and open incidents'),
      null
    );
  });
});
