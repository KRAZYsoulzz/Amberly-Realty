#!/usr/bin/env node
/**
 * Build an installable Homeward Android APK end-to-end:
 *   1. `npx vite build` (keeps public site + CRM dist/ fresh)
 *   2. `node scripts/build-apk-web.mjs` (promotes crm.html -> dist-app/index.html)
 *   3. `npx cap sync android` (syncs web bundle + native plugins)
 *   4. `gradlew assembleDebug` (or `assembleRelease` with --release)
 *   5. Copies APK to `dist-apk/Homeward-debug.apk` (or `Homeward-release.apk`)
 *
 * Automatically resolves Java 21 (Android Studio JBR) and Android SDK on Windows/macOS/Linux.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const androidDir = path.join(root, 'android');
const isRelease = process.argv.includes('--release');
const skipWeb = process.argv.includes('--skip-web');

function findJava21Home() {
  const candidates = [
    process.env.ANDROID_JAVA_HOME,
    'C:\\Program Files\\Android\\Android Studio\\jbr',
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home',
    process.env.JAVA_HOME,
  ].filter(Boolean);

  for (const dir of candidates) {
    const bin = path.join(dir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    if (!fs.existsSync(bin)) continue;
    try {
      const out = execFileSync(bin, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      void out;
    } catch {
      // java -version prints to stderr; inspect via spawnSync below
    }
    const res = spawnSync(bin, ['-version'], { encoding: 'utf8' });
    const verText = `${res.stdout || ''}\n${res.stderr || ''}`;
    const m = verText.match(/version "(\d+)/);
    if (m && Number(m[1]) >= 21) return dir;
  }
  return process.env.JAVA_HOME || '';
}

function findAndroidSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '',
    process.env.HOME ? path.join(process.env.HOME, 'Library', 'Android', 'sdk') : '',
    process.env.HOME ? path.join(process.env.HOME, 'Android', 'Sdk') : '',
  ].filter(Boolean);
  return candidates.find((d) => fs.existsSync(d)) || '';
}

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    cwd: opts.cwd || root,
    env: opts.env || process.env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

const javaHome = findJava21Home();
const sdkDir = findAndroidSdk();
if (!sdkDir) {
  throw new Error('Android SDK not found. Set ANDROID_HOME or install Android Studio SDK.');
}

// Ensure android/local.properties points to SDK (never committed; gitignored)
const localPropsPath = path.join(androidDir, 'local.properties');
const escapedSdk = sdkDir.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
fs.writeFileSync(localPropsPath, `sdk.dir=${escapedSdk}\n`);

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const buildVersion =
  process.env.HOMEWARD_OTA_VERSION ||
  `1.0.${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;

const sharedEnv = {
  ...process.env,
  HOMEWARD_OTA_VERSION: buildVersion,
};

if (!skipWeb) {
  console.log(`\n[1/4] Building web bundle (Vite, v${buildVersion})...`);
  run('npx', ['vite', 'build'], { env: sharedEnv });
  console.log('\n[2/4] Preparing dist-app/ & dist/ota/ (Homeward entrypoint + OTA bundle)...');
  run('node', ['scripts/build-apk-web.mjs'], { env: sharedEnv });
  run('node', ['scripts/build-ota.mjs'], { env: sharedEnv });
}

console.log('\n[3/4] Syncing Capacitor Android project...');
run('npx', ['cap', 'sync', 'android']);

console.log(`\n[4/4] Compiling Android ${isRelease ? 'Release' : 'Debug'} APK with Gradle...`);
const env = {
  ...process.env,
  ANDROID_HOME: sdkDir,
  ANDROID_SDK_ROOT: sdkDir,
  ...(javaHome ? { JAVA_HOME: javaHome, PATH: `${path.join(javaHome, 'bin')}${path.delimiter}${process.env.PATH}` } : {}),
};

const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const task = isRelease ? 'assembleRelease' : 'assembleDebug';
run(gradlew, [task, '--no-daemon'], { cwd: androidDir, env });

const apkSrc = isRelease
  ? path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release-unsigned.apk')
  : path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');

const signedSrc = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
const resolvedSrc = isRelease && fs.existsSync(signedSrc) ? signedSrc : apkSrc;

if (!fs.existsSync(resolvedSrc)) {
  throw new Error(`Expected APK not found at ${resolvedSrc}`);
}

const outDir = path.join(root, 'dist-apk');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, isRelease ? 'Homeward-release.apk' : 'Homeward-debug.apk');
fs.copyFileSync(resolvedSrc, outFile);

const mb = (fs.statSync(outFile).size / (1024 * 1024)).toFixed(2);
console.log(`\nAPK ready: ${outFile} (${mb} MB)`);
