#!/usr/bin/env node
/**
 * Prepare the Capacitor APK web bundle (`dist-app/`) from Vite's `dist/`.
 * Keeps `dist/index.html` untouched as the public marketing site for Netlify,
 * while promoting `dist/crm.html` to `dist-app/index.html` so the Android APK boots straight into Homeward.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const outDir = path.join(root, 'dist-app');

if (!fs.existsSync(path.join(distDir, 'crm.html'))) {
  throw new Error('dist/crm.html not found — run `npx vite build` first.');
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

// Public-only static pages & heavy 3D floorplan chunks aren't needed inside the CRM APK
const SKIP_TOP = new Set([
  'listings',
  'index.html',
  'about.html',
  'listings.html',
  'calculator.html',
  'contact.html',
  'sitemap.xml',
  'robots.txt',
]);

for (const entry of fs.readdirSync(distDir, { withFileTypes: true })) {
  if (SKIP_TOP.has(entry.name)) continue;
  const src = path.join(distDir, entry.name);
  const dst = path.join(outDir, entry.name);
  if (entry.isDirectory()) {
    fs.cpSync(src, dst, {
      recursive: true,
      filter: (filePath) => {
        const base = path.basename(filePath);
        // Drop Three.js & 3D floorplan bundles from APK assets to save ~1 MB
        return !/^(three\.module|OrbitControls|floorplan-furniture)-.+\.js$/.test(base);
      },
    });
  } else {
    fs.copyFileSync(src, dst);
  }
}

// Promote crm.html to index.html so Capacitor loads Homeward at `/`
fs.copyFileSync(path.join(distDir, 'crm.html'), path.join(outDir, 'index.html'));
console.log(`Prepared Capacitor APK webDir at ${outDir} (Homeward promoted to index.html).`);
