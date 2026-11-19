#!/usr/bin/env node
/**
 * Generate Android launcher icons, adaptive foregrounds, monochrome notification status icon,
 * and splash screen drawables from Homeward's existing `public/crm-icon-512.png` & `public/crm-splash.png`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const resDir = path.join(root, 'android', 'app', 'src', 'main', 'res');
const srcIcon = path.join(root, 'public', 'crm-icon-512.png');
const srcSplash = path.join(root, 'public', 'crm-splash.png');

if (!fs.existsSync(resDir)) {
  throw new Error('android/app/src/main/res not found — run `npx cap add android` first.');
}

const MIPMAPS = [
  { dir: 'mipmap-mdpi', icon: 48, fg: 108 },
  { dir: 'mipmap-hdpi', icon: 72, fg: 162 },
  { dir: 'mipmap-xhdpi', icon: 96, fg: 216 },
  { dir: 'mipmap-xxhdpi', icon: 144, fg: 324 },
  { dir: 'mipmap-xxxhdpi', icon: 192, fg: 432 },
];

async function makeRoundMask(size) {
  const r = size / 2;
  return Buffer.from(
    `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg"><circle cx="${r}" cy="${r}" r="${r}" fill="#fff"/></svg>`,
  );
}

for (const m of MIPMAPS) {
  const dir = path.join(resDir, m.dir);
  fs.mkdirSync(dir, { recursive: true });

  // Standard square icon
  await sharp(srcIcon).resize(m.icon, m.icon).png().toFile(path.join(dir, 'ic_launcher.png'));

  // Round icon
  const mask = await makeRoundMask(m.icon);
  await sharp(srcIcon)
    .resize(m.icon, m.icon)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_round.png'));

  // Adaptive icon foreground (centered with safe-zone padding so Android masks never clip the roof)
  const inner = Math.round(m.fg * 0.68);
  const pad = Math.floor((m.fg - inner) / 2);
  const resized = await sharp(srcIcon).resize(inner, inner).png().toBuffer();
  await sharp({
    create: { width: m.fg, height: m.fg, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: resized, left: pad, top: pad }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_foreground.png'));
}

// Adaptive icon background color (Homeward deep teal #0F5E5C)
const valuesDir = path.join(resDir, 'values');
fs.mkdirSync(valuesDir, { recursive: true });
const bgXmlPath = path.join(valuesDir, 'ic_launcher_background.xml');
fs.writeFileSync(
  bgXmlPath,
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F5E5C</color>\n</resources>\n`,
);

// Splash drawables (overwrite every density bucket so Capacitor's placeholder never appears)
const drawableDir = path.join(resDir, 'drawable');
fs.mkdirSync(drawableDir, { recursive: true });
if (fs.existsSync(srcSplash)) {
  const SPLASHES = [
    { dir: 'drawable', w: 1080, h: 1920 },
    { dir: 'drawable-port-mdpi', w: 320, h: 480 },
    { dir: 'drawable-port-hdpi', w: 480, h: 800 },
    { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
    { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
    { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
    { dir: 'drawable-land-mdpi', w: 480, h: 320 },
    { dir: 'drawable-land-hdpi', w: 800, h: 480 },
    { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
    { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
    { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
  ];
  for (const s of SPLASHES) {
    const out = path.join(resDir, s.dir);
    fs.mkdirSync(out, { recursive: true });
    await sharp(srcSplash)
      .resize(s.w, s.h, { fit: 'contain', background: { r: 233, g: 228, b: 220, alpha: 1 } })
      .png()
      .toFile(path.join(out, 'splash.png'));
  }
}

// Crisp white vector notification status bar icon (Android requires monochrome white + alpha)
const notifIconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFF"
        android:pathData="M12,3L2,11h3v9h5v-6h4v6h5v-9h3L12,3z" />
</vector>
`;
fs.writeFileSync(path.join(drawableDir, 'ic_stat_homeward.xml'), notifIconXml);

console.log('Generated Android mipmap launcher icons, splash screen, and ic_stat_homeward notification icon.');
