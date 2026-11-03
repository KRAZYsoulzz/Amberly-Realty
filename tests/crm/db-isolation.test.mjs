import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

/**
 * Tenant-isolation tests for the crm migrations, run against a SCRATCH Postgres (never Supabase).
 *   HW_PG_ARGS="-h /tmp -p 54329 -U postgres"   (psql connection args; the role must be a superuser)
 *   HW_PG_PSQL=psql                              (optional path to psql)
 * Skipped when HW_PG_ARGS is not set.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = (process.env.HW_PG_ARGS || '').split(/\s+/).filter(Boolean);
const psql = process.env.HW_PG_PSQL || 'psql';
const DB = 'homeward_isolation_test';

function run(extra, opts = {}) {
  const r = spawnSync(psql, [...args, '-v', 'ON_ERROR_STOP=1', '-q', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', ...extra], { encoding: 'utf8' });
  if (r.status !== 0 && !opts.allowFail) assert.fail(`psql ${extra.join(' ')} failed:\n${(r.stderr || '').split('\n').filter((l) => !/NOTICE:/.test(l)).join('\n')}`);
  return r;
}

test('multi-tenant migrations: isolation, sign-up and lead routing (scratch Postgres)', { skip: args.length === 0 && 'set HW_PG_ARGS to run' }, () => {
  run(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${DB}`, '-c', `CREATE DATABASE ${DB}`]);
  try {
    const sqlDir = path.join(root, 'supabase');
    run(['-d', DB, '-f', path.join(sqlDir, 'tests/stub-supabase.sql')]);
    const migs = fs.readdirSync(path.join(sqlDir, 'migrations')).filter((f) => f.endsWith('.sql')).sort();
    for (const m of migs) {
      // Clients that exist before the seller-stage migration, on buyer stages: it must move the Sellers.
      if (m === '20261109000000_homeward_seller_stages.sql') run(['-d', DB, '-f', path.join(sqlDir, 'tests/seller_stages.pre.sql')]);
      run(['-d', DB, '-f', path.join(sqlDir, 'migrations', m)]);
      // An Amberly-style legacy owner exists before the multi-tenant migration runs.
      if (m === '20261106000000_amberly_crm_followups_avatars.sql') run(['-d', DB, '-f', path.join(sqlDir, 'tests/legacy-owner.sql')]);
    }
    const out = spawnSync(psql, [...args, '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-f', path.join(sqlDir, 'tests/multi_tenant.test.sql')], { encoding: 'utf8' });
    const log = out.stderr || '';
    const passes = (log.match(/PASS:/g) || []).length;
    assert.equal(out.status, 0, `SQL tests failed:\n${log.split('\n').filter((l) => /FAIL|ERROR/.test(l)).join('\n')}`);
    assert.ok(passes >= 40, `expected 40+ passing assertions, got ${passes}`);

    // Seller stages + the seller listing link, on the same database (upgrade path with pre-existing clients).
    const sellers = spawnSync(psql, [...args, '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-f', path.join(sqlDir, 'tests/seller_stages.test.sql')], { encoding: 'utf8' });
    assert.equal(sellers.status, 0, `seller stage SQL tests failed:\n${(sellers.stderr || '').split('\n').filter((l) => /FAIL|ERROR|DETAIL/.test(l)).join('\n')}`);
    assert.ok((sellers.stderr.match(/PASS:/g) || []).length >= 25, 'expected 25+ passing seller assertions');
    // The newest migration is safe to run again.
    run(['-d', DB, '-f', path.join(sqlDir, 'migrations/20261109000000_homeward_seller_stages.sql')]);
  } finally {
    run(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${DB}`], { allowFail: true });
  }
});

function buildBundle(outDir) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts/build-fresh-sql.mjs'), '--out', outDir], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return fs.readdirSync(outDir).filter((n) => /^homeward_v2_fresh.*\.sql$/.test(n)).sort();
}

test('fresh-project bundle: the committed file is what the generator makes, one file under 100 KB', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-bundle-'));
  try {
    const built = buildBundle(tmp);
    const committed = fs.readdirSync(path.join(root, 'supabase/bundles')).filter((n) => /^homeward_v2_fresh.*\.sql$/.test(n)).sort();
    assert.deepEqual(built, committed, 'same files (run: node scripts/build-fresh-sql.mjs)');
    for (const n of built) assert.equal(fs.readFileSync(path.join(tmp, n), 'utf8'), fs.readFileSync(path.join(root, 'supabase/bundles', n), 'utf8'), `${n} is stale: run node scripts/build-fresh-sql.mjs`);
    for (const n of built) assert.ok(fs.statSync(path.join(tmp, n)).size < 100 * 1024, `${n} under 100 KB`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('fresh-project bundle: runs on an empty project, twice, and the seller tests pass (scratch Postgres)', { skip: args.length === 0 && 'set HW_PG_ARGS to run' }, () => {
  const FRESH = 'homeward_fresh_bundle_test';
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hw-bundle-'));
  run(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${FRESH}`, '-c', `CREATE DATABASE ${FRESH}`]);
  try {
    const sqlDir = path.join(root, 'supabase');
    run(['-d', FRESH, '-f', path.join(sqlDir, 'tests/stub-supabase.sql')]);
    const parts = buildBundle(tmp);
    for (let pass = 0; pass < 2; pass += 1) for (const p of parts) run(['-d', FRESH, '-f', path.join(tmp, p)]);
    const out = spawnSync(psql, [...args, '-d', FRESH, '-v', 'ON_ERROR_STOP=1', '-q', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-f', path.join(sqlDir, 'tests/seller_stages.test.sql')], { encoding: 'utf8' });
    assert.equal(out.status, 0, `seller SQL tests failed on a fresh project:\n${(out.stderr || '').split('\n').filter((l) => /FAIL|ERROR|DETAIL/.test(l)).join('\n')}`);
  } finally {
    run(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${FRESH}`], { allowFail: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
