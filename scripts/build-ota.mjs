#!/usr/bin/env node
/**
 * Build the self-hosted Over-The-Air (OTA) update bundle for the Homeward Android APK.
 *
 * Reads `dist-app/` (prepared by `scripts/build-apk-web.mjs`), zips it with forward-slash
 * root-relative paths using `fflate`, computes SHA-256, and writes into `dist/ota/`:
 *   - `dist/ota/homeward-<version>.zip`
 *   - `dist/ota/manifest.json`
 *
 * When deployed to Netlify (`https://homewardcrm.netlify.app`), installed Homeward APKs
 * automatically fetch `/ota/manifest.json`, download any newer bundle in the background,
 * and apply it safely with automatic rollback protection via `@capgo/capacitor-updater`.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distAppDir = path.join(root, 'dist-app');
const distOtaDir = path.join(root, 'dist', 'ota');

function makeDefaultVersion(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `1.0.${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
}

/** Extract the exact version baked into `dist-app/assets/crm-*.js` if present. */
function detectBakedVersion(appDir) {
  const assetsDir = path.join(appDir, 'assets');
  if (!fs.existsSync(assetsDir)) return '';
  for (const name of fs.readdirSync(assetsDir)) {
    if (!/^crm-.+\.js$/.test(name)) continue;
    const text = fs.readFileSync(path.join(assetsDir, name), 'utf8');
    const m = text.match(/HOMEWARD_BUILT_IN_VERSION="(\d+\.\d+\.\d+)"/) || text.match(/\b(1\.\d+\.\d{12})\b/);
    if (m) return m[1];
  }
  return '';
}

function collectFiles(dir, prefix = '', out = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectFiles(full, rel, out);
    } else if (entry.isFile()) {
      out[rel] = new Uint8Array(fs.readFileSync(full));
    }
  }
  return out;
}

export function buildOtaBundle({
  appDir = distAppDir,
  outDir = distOtaDir,
  version,
  siteUrl,
  minNativeVersion = '1.0',
} = {}) {
  if (!fs.existsSync(path.join(appDir, 'index.html'))) {
    throw new Error(`OTA source missing index.html at ${appDir} — run build-apk-web.mjs first.`);
  }

  const resolvedVersion = String(
    version || process.env.HOMEWARD_OTA_VERSION || detectBakedVersion(appDir) || makeDefaultVersion(),
  ).trim();

  const resolvedBase = String(
    siteUrl ||
      process.env.URL ||
      process.env.VITE_CRM_SITE_URL ||
      'https://homewardcrm.netlify.app',
  )
    .trim()
    .replace(/\/+$/, '');

  const files = collectFiles(appDir);
  const zipped = zipSync(files, { level: 6 });
  const zipBuf = Buffer.from(zipped);
  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const zipName = `homeward-${resolvedVersion}.zip`;
  const zipPath = path.join(outDir, zipName);
  fs.writeFileSync(zipPath, zipBuf);

  const relPath = `/ota/${zipName}`;
  const manifest = {
    version: resolvedVersion,
    url: `${resolvedBase}${relPath}`,
    path: relPath,
    sha256,
    checksum: sha256,
    size: zipBuf.length,
    minNativeVersion,
    builtAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, zipPath };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const { manifest, zipPath } = buildOtaBundle();
  const kb = (manifest.size / 1024).toFixed(1);
  console.log(`OTA bundle ready: ${zipPath} (${kb} KB, v${manifest.version})`);
}
