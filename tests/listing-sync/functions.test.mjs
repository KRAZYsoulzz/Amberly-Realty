import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import cron, { config as cronConfig, dispatchAll } from '../../netlify/functions/listing-sync-cron.mjs';
import { handleSync, secretMatches } from '../../netlify/functions/listing-sync-background.mjs';
import { createSupabaseDb } from '../../scripts/lib/listing-sync-db.mjs';

const silent = { log() {}, warn() {}, error() {} };
const ENV = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-key-VALUE', LISTING_SYNC_SECRET: 's3cret', URL: 'https://site.netlify.app' };
const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';

describe('listing-sync-cron', () => {
  it('is scheduled every 12 hours (NTREIS refresh rule)', () => {
    assert.equal(cronConfig.schedule, '0 */12 * * *');
    assert.equal(typeof cron, 'function');
  });

  it('throws a clear error naming missing env vars, never their values', async () => {
    await assert.rejects(dispatchAll({ env: { SUPABASE_SERVICE_ROLE_KEY: 'abc-secret-value' }, log: silent }), (e) => {
      assert.match(e.message, /missing env: SUPABASE_URL, LISTING_SYNC_SECRET, URL/);
      assert.ok(!e.message.includes('abc-secret-value'));
      return true;
    });
  });

  it('hands every agent with a source to the background function, with the secret', async () => {
    const posts = [];
    const fetchImpl = async (url, init) => { posts.push({ url, init }); return new Response(null, { status: 202 }); };
    const db = { listAgents: async () => [{ owner_id: A, listing_source_url: 'https://a.example/l' }, { owner_id: B, listing_source_url: 'https://b.example/l' }] };
    const out = await dispatchAll({ env: ENV, fetchImpl, db, log: silent });
    assert.deepEqual(out, { agents: 2, dispatched: 2 });
    assert.equal(posts[0].url, 'https://site.netlify.app/.netlify/functions/listing-sync-background');
    assert.equal(posts[0].init.headers['x-listing-sync-secret'], 's3cret');
    assert.deepEqual(JSON.parse(posts[1].init.body), { ownerId: B });
  });

  it('records a failed run and fails loudly when an agent cannot be started', async () => {
    const recorded = [];
    const errors = [];
    const fetchImpl = async (url, init) => (JSON.parse(init.body).ownerId === A ? new Response('x', { status: 500 }) : new Response(null, { status: 202 }));
    const db = {
      listAgents: async () => [{ owner_id: A, listing_source_url: 'https://a.example/l' }, { owner_id: B, listing_source_url: 'https://b.example/l' }],
      recordFailedRun: async (r) => recorded.push(r),
    };
    await assert.rejects(dispatchAll({ env: ENV, fetchImpl, db, log: { ...silent, error: (m) => errors.push(m) } }), /1 of 2 agent syncs could not be started/);
    assert.equal(recorded.length, 1);
    assert.equal(recorded[0].ownerId, A);
    assert.match(recorded[0].error, /could not be started/);
    assert.ok(errors.length >= 1);
  });
});

describe('listing-sync-background', () => {
  const req = (secret, body) => new Request('https://site.netlify.app/.netlify/functions/listing-sync-background', {
    method: 'POST', headers: secret ? { 'x-listing-sync-secret': secret } : {}, body: JSON.stringify(body),
  });

  it('compares secrets safely', () => {
    assert.equal(secretMatches('abc', 'abc'), true);
    assert.equal(secretMatches('abc', 'abd'), false);
    assert.equal(secretMatches('', 'abc'), false);
    assert.equal(secretMatches('abc', undefined), false);
  });

  it('rejects requests without the secret, and malformed ones', async () => {
    let ran = 0;
    const sync = async () => { ran += 1; return { status: 'success' }; };
    assert.equal((await handleSync({ req: req(null, { ownerId: A }), env: ENV, db: {}, sync, log: silent })).reason, 'unauthorized');
    assert.equal((await handleSync({ req: req('wrong', { ownerId: A }), env: ENV, db: {}, sync, log: silent })).reason, 'unauthorized');
    assert.equal((await handleSync({ req: req('s3cret', { ownerId: 'x; drop table' }), env: ENV, db: {}, sync, log: silent })).reason, 'bad_request');
    assert.equal(ran, 0);
  });

  it('runs one agent’s sync using the source URL from their profile', async () => {
    const seen = [];
    const db = { getAgent: async () => ({ owner_id: A, listing_source_url: 'https://a.example/l' }), lastRun: async () => null };
    const sync = async (args) => { seen.push(args); return { status: 'success' }; };
    const out = await handleSync({ req: req('s3cret', { ownerId: A }), env: ENV, db, sync, log: silent });
    assert.equal(out.ok, true);
    assert.equal(seen[0].ownerId, A);
    assert.equal(seen[0].sourceUrl, 'https://a.example/l');
  });

  it('records a failure when the agent has no source URL', async () => {
    const recorded = [];
    const db = { getAgent: async () => ({ owner_id: A, listing_source_url: null }), recordFailedRun: async (r) => recorded.push(r) };
    const out = await handleSync({ req: req('s3cret', { ownerId: A }), env: ENV, db, sync: async () => ({}), log: silent });
    assert.equal(out.reason, 'no_source');
    assert.equal(recorded.length, 1);
  });

  it('skips a duplicate trigger while a run is already in progress', async () => {
    let ran = 0;
    const db = {
      getAgent: async () => ({ owner_id: A, listing_source_url: 'https://a.example/l' }),
      lastRun: async () => ({ status: 'running', started_at: new Date(Date.now() - 60000).toISOString() }),
    };
    const out = await handleSync({ req: req('s3cret', { ownerId: A }), env: ENV, db, sync: async () => { ran += 1; }, log: silent });
    assert.equal(out.reason, 'already_running');
    assert.equal(ran, 0);
  });

  it('records and logs an unexpected crash', async () => {
    const recorded = [];
    const errors = [];
    const db = { getAgent: async () => { throw new Error('db down'); }, recordFailedRun: async (r) => recorded.push(r) };
    const out = await handleSync({ req: req('s3cret', { ownerId: A }), env: ENV, db, sync: async () => ({}), log: { ...silent, error: (m) => errors.push(m) } });
    assert.equal(out.reason, 'error');
    assert.match(recorded[0].error, /db down/);
    assert.ok(errors.some((m) => /FAILED/.test(m)));
  });
});

describe('createSupabaseDb (REST shapes, no network)', () => {
  function recorder(responses = {}) {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url: String(url), init });
      const key = Object.keys(responses).find((k) => String(url).includes(k));
      return new Response(key ? JSON.stringify(responses[key]) : '[]', { status: 200 });
    };
    return { calls, fetchImpl };
  }

  it('targets the crm schema with the service key, and upserts on (owner_id, source_listing_id)', async () => {
    const { calls, fetchImpl } = recorder();
    const db = createSupabaseDb({ url: ENV.SUPABASE_URL, serviceKey: ENV.SUPABASE_SERVICE_ROLE_KEY, fetchImpl });
    await db.upsertListing({ owner_id: A, source_listing_id: '1' });
    assert.match(calls[0].url, /\/rest\/v1\/listings\?on_conflict=owner_id,source_listing_id$/);
    assert.equal(calls[0].init.headers['Content-Profile'], 'crm');
    assert.match(calls[0].init.headers.Prefer, /merge-duplicates/);
  });

  it('deactivate is a PATCH that sets is_active=false only for active rows not in the seen list, never a DELETE', async () => {
    const { calls, fetchImpl } = recorder({ listings: [{ id: 1 }] });
    const db = createSupabaseDb({ url: ENV.SUPABASE_URL, serviceKey: 'k', fetchImpl });
    const n = await db.deactivateMissing(A, ['1', '2']);
    assert.equal(n, 1);
    assert.equal(calls[0].init.method, 'PATCH');
    assert.match(decodeURIComponent(calls[0].url), /is_active=eq\.true&source_listing_id=not\.in\.\("1","2"\)/);
    assert.deepEqual(JSON.parse(calls[0].init.body).is_active, false);
    assert.ok(!calls.some((c) => c.init.method === 'DELETE'));
  });

  it('uploads into the crm-listing-photos bucket only', async () => {
    const { calls, fetchImpl } = recorder();
    const db = createSupabaseDb({ url: ENV.SUPABASE_URL, serviceKey: 'k', fetchImpl });
    const url = await db.uploadPhoto(`${A}/1/00-abc.jpg`, Buffer.from([1]), 'image/jpeg');
    assert.match(calls[0].url, /\/storage\/v1\/object\/crm-listing-photos\//);
    assert.equal(calls[0].init.headers['x-upsert'], 'true');
    assert.equal(url, `https://proj.supabase.co/storage/v1/object/public/crm-listing-photos/${A}/1/00-abc.jpg`);
  });

  it('error messages never contain the service key', async () => {
    const fetchImpl = async () => new Response('denied', { status: 401 });
    const db = createSupabaseDb({ url: ENV.SUPABASE_URL, serviceKey: 'super-secret-key', fetchImpl });
    await assert.rejects(db.listAgents(), (e) => { assert.ok(!e.message.includes('super-secret-key')); return true; });
  });
});