import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../supabase/migrations/20261108000000_crm_listings_sync.sql');
const sql = fs.readFileSync(file, 'utf8');
const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');

describe('20261108000000_crm_listings_sync.sql (static checks; the file is applied by hand, never by the sync)', () => {
  it('has no BOM and is one transaction', () => {
    assert.notEqual(sql.charCodeAt(0), 0xfeff);
    assert.match(code, /^\s*BEGIN;/);
    assert.match(code, /COMMIT;/);
  });
  it('never deletes or drops anything', () => {
    assert.ok(!/\b(DROP\s+(TABLE|SCHEMA|COLUMN|FUNCTION|BUCKET)|TRUNCATE|DELETE\s+FROM)\b/i.test(code));
  });
  it('only touches the crm schema and the one new bucket', () => {
    assert.ok(!/\bpublic\./i.test(code));
    assert.ok(!/\bprivate\./i.test(code));
    const buckets = [...code.matchAll(/INSERT INTO storage\.buckets[\s\S]*?VALUES \('([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(buckets, ['crm-listing-photos']);
    assert.ok(!/ON storage\.objects/i.test(code), 'no storage.objects policies: only the service role may write');
    for (const m of code.matchAll(/(?:CREATE TABLE IF NOT EXISTS|ALTER TABLE|ON TABLE)\s+([a-z_.]+)/gi)) assert.match(m[1], /^crm\./);
  });
  it('enables RLS and grants nothing to anon on the tables', () => {
    for (const t of ['listings', 'listing_sync_runs']) {
      assert.match(code, new RegExp(`ALTER TABLE crm\\.${t} ENABLE ROW LEVEL SECURITY`));
      assert.match(code, new RegExp(`REVOKE ALL ON TABLE crm\\.${t} FROM PUBLIC, anon, authenticated`));
      assert.ok(!new RegExp(`GRANT[^;]*ON TABLE crm\\.${t} TO[^;]*anon`, 'i').test(code));
    }
  });
  it('owner policies use the existing crm.is_crm_owner() + owner_id pattern', () => {
    const policies = [...code.matchAll(/CREATE POLICY[\s\S]*?;/g)].map((m) => m[0]);
    assert.ok(policies.length >= 3);
    for (const p of policies) assert.match(p, /crm\.is_crm_owner\(\) AND owner_id = auth\.uid\(\)/);
  });
  it('the public RPC is the only thing anon can execute, and it is hardened', () => {
    assert.match(code, /GRANT EXECUTE ON FUNCTION crm\.public_listings\(TEXT\) TO anon/);
    assert.match(code, /SECURITY DEFINER\s+SET search_path = ''/);
    assert.match(code, /AND l\.is_active/);
    assert.ok(!/owner_id\s+UUID[^,]*,\s*\n[^)]*RETURNS/.test(code));
    const returns = /RETURNS TABLE \(([\s\S]*?)\)\s*LANGUAGE/.exec(code)[1];
    assert.ok(!/owner_id|error/.test(returns), 'public output must not include owner ids or sync errors');
  });
  it('is safe to re-run', () => {
    assert.ok(!/CREATE TABLE (?!IF NOT EXISTS)/.test(code));
    assert.ok(/ADD COLUMN IF NOT EXISTS listing_source_url/.test(code));
    assert.ok(/ON CONFLICT \(id\) DO UPDATE/.test(code));
  });
});