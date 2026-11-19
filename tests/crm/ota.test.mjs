import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';

import {
  compareVersions,
  isUpdateEligible,
  resolveActiveBundleVersion,
  resolveBundleChecksum,
  resolveBundleUrl,
  resolveOtaBaseUrl,
} from '../../src/js/crm/ota-updater.js';
import { buildOtaBundle } from '../../scripts/build-ota.mjs';

const SAMPLE_SHA = 'a'.repeat(64);

test('compareVersions handles semver and UTC timestamp dotted versions', () => {
  assert.equal(compareVersions('1.0.202611190400', '1.0.202611190340'), 1);
  assert.equal(compareVersions('1.0.202611190340', '1.0.202611190340'), 0);
  assert.equal(compareVersions('1.0.202611190340', '1.0.202611190400'), -1);
  assert.equal(compareVersions('2.0.0', '1.9.999999999999'), 1);
  assert.equal(compareVersions('v1.2', '1.2.0'), 0);
});

test('isUpdateEligible enforces newer version, minNativeVersion, SHA-256 checksum, and HTTPS URL', () => {
  const manifest = {
    version: '1.0.202611190400',
    url: 'https://homewardcrm.netlify.app/ota/homeward-1.0.202611190400.zip',
    sha256: SAMPLE_SHA,
    minNativeVersion: '1.0',
  };
  assert.equal(
    isUpdateEligible({ currentVersion: '1.0.202611190340', nativeVersion: '1.0', manifest }),
    true,
  );
  // Missing or invalid SHA-256 checksum rejected (Capgo v7 requires checksum)
  assert.equal(
    isUpdateEligible({
      currentVersion: '1.0.202611190340',
      nativeVersion: '1.0',
      manifest: { ...manifest, sha256: '' },
    }),
    false,
  );
  // Same or older version rejected
  assert.equal(
    isUpdateEligible({ currentVersion: '1.0.202611190400', nativeVersion: '1.0', manifest }),
    false,
  );
  assert.equal(
    isUpdateEligible({ currentVersion: '1.0.202611190500', nativeVersion: '1.0', manifest }),
    false,
  );
  // Native APK too old for minNativeVersion -> rejected
  assert.equal(
    isUpdateEligible({
      currentVersion: '1.0.202611190340',
      nativeVersion: '1.0',
      manifest: { ...manifest, minNativeVersion: '2.0' },
    }),
    false,
  );
  // Non-HTTPS URL rejected
  assert.equal(
    isUpdateEligible({
      currentVersion: '1.0.202611190340',
      nativeVersion: '1.0',
      manifest: { version: '1.0.202611190400', url: 'http://evil.example/bundle.zip', sha256: SAMPLE_SHA },
    }),
    false,
  );
});

test('resolveActiveBundleVersion keeps BUILT_IN_VERSION for builtin bundle and uses OTA version when applied', () => {
  assert.equal(
    resolveActiveBundleVersion({ bundle: { id: 'builtin', version: '1.0' }, native: '1.0' }, '1.0.202611190709'),
    '1.0.202611190709',
  );
  assert.equal(
    resolveActiveBundleVersion({ bundle: { id: 'abc123', version: '1.0.202611190830' }, native: '1.0' }, '1.0.202611190709'),
    '1.0.202611190830',
  );
  assert.equal(resolveBundleChecksum({ sha256: SAMPLE_SHA.toUpperCase() }), SAMPLE_SHA);
  assert.equal(resolveBundleChecksum({ checksum: SAMPLE_SHA }), SAMPLE_SHA);
  assert.equal(resolveBundleChecksum({ sha256: 'not-a-sha' }), '');
});

test('resolveOtaBaseUrl and resolveBundleUrl build clean HTTPS paths', () => {
  assert.equal(resolveOtaBaseUrl('https://homewardcrm.netlify.app/'), 'https://homewardcrm.netlify.app');
  assert.equal(resolveOtaBaseUrl('http://insecure.local'), 'https://homewardcrm.netlify.app');
  assert.equal(
    resolveBundleUrl({ path: '/ota/homeward-1.0.2.zip' }, 'https://homewardcrm.netlify.app'),
    'https://homewardcrm.netlify.app/ota/homeward-1.0.2.zip',
  );
});

test('buildOtaBundle zips dist-app with forward-slash root paths and valid manifest.json', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'homeward-ota-'));
  try {
    const appDir = path.join(tmp, 'dist-app');
    const outDir = path.join(tmp, 'ota');
    fs.mkdirSync(path.join(appDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Homeward</title>');
    fs.writeFileSync(path.join(appDir, 'assets', 'app.js'), 'console.log("ok");');

    const { manifest, zipPath } = buildOtaBundle({
      appDir,
      outDir,
      version: '1.0.202611190400',
      siteUrl: 'https://homewardcrm.netlify.app',
    });

    assert.equal(manifest.version, '1.0.202611190400');
    assert.equal(manifest.url, 'https://homewardcrm.netlify.app/ota/homeward-1.0.202611190400.zip');
    assert.match(manifest.sha256, /^[0-9a-f]{64}$/);
    assert.ok(fs.existsSync(zipPath));
    assert.ok(fs.existsSync(path.join(outDir, 'manifest.json')));

    const extracted = unzipSync(new Uint8Array(fs.readFileSync(zipPath)));
    assert.ok('index.html' in extracted, 'zip root must contain index.html');
    assert.ok('assets/app.js' in extracted, 'zip must use forward-slash paths');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
