import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const sourceDir = path.join(rootDir, 'source-assets');
const outputDir = path.join(rootDir, 'src/assets/images');

fs.mkdirSync(outputDir, { recursive: true });

const HEADSHOT_URL = 'https://i3.moxi.onl/img-pr/a/5642be06-9084-452e-b32c-5f021a442e0c/0_7_full.jpg';

async function convert() {
  console.log('🖼️ Converting assets to WebP...');

  const heroSource = path.join(sourceDir, 'hero.png');
  const heroDest = path.join(outputDir, 'hero-bg.webp');
  if (fs.existsSync(heroSource)) {
    await sharp(heroSource)
      .resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality: 82, effort: 6 })
      .toFile(heroDest);
    console.log(`✅ Converted hero.png -> ${heroDest}`);
  }

  const aboutSource = path.join(sourceDir, 'about.png');
  const aboutDest = path.join(outputDir, 'about-caregiver.webp');
  if (fs.existsSync(aboutSource)) {
    await sharp(aboutSource)
      .resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality: 82, effort: 6 })
      .toFile(aboutDest);
    console.log(`✅ Converted about.png -> ${aboutDest}`);
  }

  // Headshot asset
  const headshotDest = path.join(outputDir, 'amberly-plyler.webp');
  if (!fs.existsSync(headshotDest)) {
    console.log(`📥 Downloading agent portrait from ${HEADSHOT_URL}...`);
    const res = await fetch(HEADSHOT_URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      }
    });
    if (!res.ok) {
      throw new Error(`Failed to download headshot: HTTP ${res.status}`);
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    await sharp(buffer)
      .resize({ width: 800, withoutEnlargement: true })
      .webp({ quality: 85, effort: 6 })
      .toFile(headshotDest);
    console.log(`✅ Created optimized headshot: ${headshotDest}`);
  } else {
    console.log(`ℹ️ Headshot already exists at ${headshotDest}`);
  }

  console.log('✨ Image conversion completed.');
}

convert().catch((err) => {
  console.error('❌ Image conversion failed:', err);
  process.exit(1);
});
