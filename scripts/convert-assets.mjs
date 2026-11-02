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

async function convert() {
  console.log('🖼️ Converting mood assets to WebP...');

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

  console.log('✨ Image conversion completed.');
}

convert().catch(err => {
  console.error('❌ Image conversion failed:', err);
  process.exit(1);
});
