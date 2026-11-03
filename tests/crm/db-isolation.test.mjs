import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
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
      run(['-d', DB, '-f', path.join(sqlDir, 'migrations', m)]);
      // An Amberly-style legacy owner exists before the multi-tenant migration runs.
      if (m === '20261106000000_amberly_crm_followups_avatars.sql') run(['-d', DB, '-f', path.join(sqlDir, 'tests/legacy-owner.sql')]);
    }
    const out = spawnSync(psql, [...args, '-d', DB, '-v', 'ON_ERROR_STOP=1', '-q', '-o', process.platform === 'win32' ? 'NUL' : '/dev/null', '-f', path.join(sqlDir, 'tests/multi_tenant.test.sql')], { encoding: 'utf8' });
    const log = out.stderr || '';
    const passes = (log.match(/PASS:/g) || []).length;
    assert.equal(out.status, 0, `SQL tests failed:\n${log.split('\n').filter((l) => /FAIL|ERROR/.test(l)).join('\n')}`);
    assert.ok(passes >= 40, `expected 40+ passing assertions, got ${passes}`);
  } finally {
    run(['-d', 'postgres', '-c', `DROP DATABASE IF EXISTS ${DB}`], { allowFail: true });
  }
});
