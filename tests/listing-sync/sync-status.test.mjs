import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRunFetcher, describeSyncStatus, formatAgo } from '../../src/js/crm/sync-status.js';

const NOW = Date.parse('2026-11-03T18:00:00Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
const H = 3600000;
const M = 60000;

describe('formatAgo', () => {
  it('reads naturally', () => {
    assert.equal(formatAgo(NOW - 20000, NOW), 'just now');
    assert.equal(formatAgo(NOW - 5 * M, NOW), '5m ago');
    assert.equal(formatAgo(NOW - 3 * H, NOW), '3h ago');
    assert.equal(formatAgo(NOW - 47 * H, NOW), '47h ago');
    assert.equal(formatAgo(NOW - 72 * H, NOW), '3d ago');
    assert.equal(formatAgo(NOW + H, NOW), 'just now');
  });
});

describe('describeSyncStatus', () => {
  it('no runs yet', () => {
    assert.equal(describeSyncStatus({ latest: null }, NOW).state, 'none');
    assert.equal(describeSyncStatus(undefined, NOW).state, 'none');
  });
  it('success shows "synced X ago"', () => {
    const v = describeSyncStatus({ latest: { status: 'success', finished_at: ago(3 * H), upserted_count: 3 } }, NOW);
    assert.equal(v.state, 'ok');
    assert.equal(v.label, 'Listings synced 3h ago');
  });
  it('success older than 13h is flagged stale', () => {
    const v = describeSyncStatus({ latest: { status: 'success', finished_at: ago(20 * H) } }, NOW);
    assert.equal(v.state, 'stale');
    assert.equal(v.label, 'Listings synced 20h ago');
  });
  it('failed says so and points at the last good sync', () => {
    const v = describeSyncStatus({ latest: { status: 'failed', error: 'HTTP 503', started_at: ago(H) }, lastGood: { finished_at: ago(13 * H) } }, NOW);
    assert.equal(v.state, 'failed');
    assert.equal(v.label, 'Listing sync failed');
    assert.match(v.title, /Last good sync 13h ago/);
    assert.match(v.title, /HTTP 503/);
  });
  it('failed with no good sync ever', () => {
    const v = describeSyncStatus({ latest: { status: 'failed', started_at: ago(H) } }, NOW);
    assert.match(v.title, /No successful sync yet/);
  });
  it('partial is a soft warning', () => {
    const v = describeSyncStatus({ latest: { status: 'partial', finished_at: ago(H), error: '2 photos pending' } }, NOW);
    assert.equal(v.state, 'warn');
    assert.equal(v.title, '2 photos pending');
  });
  it('running shows progress, but a run stuck for 20+ minutes counts as failed', () => {
    assert.equal(describeSyncStatus({ latest: { status: 'running', started_at: ago(2 * M) } }, NOW).state, 'running');
    assert.equal(describeSyncStatus({ latest: { status: 'running', started_at: ago(30 * M) } }, NOW).state, 'failed');
  });
});

describe('createRunFetcher', () => {
  it('asks for the latest run and the last good run in the crm schema with the user token', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify([{ status: 'success' }]), { status: 200 }); };
    const out = await createRunFetcher({ supabaseUrl: 'https://p.supabase.co/', anonKey: 'anon', getToken: () => 'user-jwt', fetchImpl })();
    assert.equal(calls.length, 2);
    assert.ok(calls.every((c) => c.init.headers['Accept-Profile'] === 'crm' && c.init.headers.Authorization === 'Bearer user-jwt'));
    assert.ok(calls.some((c) => /status=in\.\(success,partial\)/.test(c.url)));
    assert.equal(out.latest.status, 'success');
  });
  it('rejects on HTTP errors so the indicator can say status is unavailable', async () => {
    const fetchImpl = async () => new Response('no', { status: 401 });
    await assert.rejects(createRunFetcher({ supabaseUrl: 'https://p', anonKey: 'a', fetchImpl })(), /HTTP 401/);
  });
});
describe('mountSyncIndicator', () => {
  // A tiny stand-in for the DOM (these tests run in plain Node).
  function fakeDoc() {
    const byId = new Map();
    const mk = (tag) => ({ tag, attrs: {}, children: [], className: '', textContent: '', title: '', removed: false,
      setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); if (c.id) byId.set(c.id, c); }, remove() { this.removed = true; } });
    const doc = { head: mk('head'), createElement: mk, getElementById: (id) => byId.get(id) || null };
    doc.head.appendChild = (c) => { doc.head.children.push(c); if (c.id) byId.set(c.id, c); };
    return doc;
  }

  it('renders the status text (as text, not HTML), injects its style once, and cleans up', async () => {
    const { mountSyncIndicator } = await import('../../src/js/crm/sync-status.js');
    const doc = fakeDoc();
    const box = { ownerDocument: doc, children: [], appendChild(c) { this.children.push(c); } };
    const evil = '<img src=x onerror=alert(1)>';
    const fetchRuns = async () => ({ latest: { status: 'failed', error: evil, started_at: ago(H) }, lastGood: null });
    const h1 = mountSyncIndicator(box, { fetchRuns, refreshMs: 0, now: () => NOW });
    await h1.refresh();
    const el = box.children[0];
    assert.equal(el.attrs.role, 'status');
    assert.equal(el.textContent, 'Listing sync failed');
    assert.ok(el.className.includes('sync-indicator--failed'));
    assert.ok(el.title.includes(evil)); // only ever set through .title / .textContent
    assert.equal(doc.head.children.length, 1);
    const h2 = mountSyncIndicator(box, { fetchRuns, refreshMs: 0, now: () => NOW });
    assert.equal(doc.head.children.length, 1);
    h1.destroy(); h2.destroy();
    assert.ok(el.removed);
  });

  it('says status is unavailable when loading fails', async () => {
    const { mountSyncIndicator } = await import('../../src/js/crm/sync-status.js');
    const doc = fakeDoc();
    const box = { ownerDocument: doc, children: [], appendChild(c) { this.children.push(c); } };
    const h = mountSyncIndicator(box, { fetchRuns: async () => { throw new Error('x'); }, refreshMs: 0 });
    await h.refresh();
    assert.equal(box.children[0].textContent, 'Listing status unavailable');
    h.destroy();
  });
});