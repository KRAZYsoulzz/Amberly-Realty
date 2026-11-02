import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../');

const testimonialsPath = path.join(rootDir, 'src/data/testimonials.json');
const reviewsMetaPath = path.join(rootDir, 'src/data/reviews-meta.json');

const PROFILE_URL = 'https://www.century21.com/agent/detail/tx/weatherford/agents/amberly-plyler/aid-P00200000000034ez7URLcNXcaD2tX2GVNnFAAxH';

function findChromeExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  const candidates = [
    // Windows
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe'),
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google\\Chrome\\Application\\chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google\\Chrome\\Application\\chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Chromium\\Application\\chrome.exe'),
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
    // Linux
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium'
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return null;
}

function normalizeSide(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'BUYER') return 'Buyer';
  if (s === 'SELLER') return 'Seller';
  if (s === 'TENANT') return 'Tenant';
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function stableHash(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

async function scrapeReviews() {
  if (process.env.SYNC_OFFLINE_TEST === '1') {
    throw new Error('Simulated network failure (SYNC_OFFLINE_TEST=1)');
  }

  const chromePath = findChromeExecutable();
  if (!chromePath) {
    throw new Error('Chrome/Chromium executable not found on host');
  }

  let playwrightModule;
  try {
    playwrightModule = await import('playwright-core');
  } catch (err) {
    throw new Error(`playwright-core could not be imported: ${err.message}`);
  }

  const { chromium } = playwrightModule;
  if (!chromium) {
    throw new Error('chromium export not found in playwright-core');
  }

  console.log(`🌐 Launching headless browser with executable: ${chromePath}`);
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true
  });

  try {
    const page = await browser.newPage();
    const collectedMap = new Map();
    let totalResults = 0;

    page.on('response', async (res) => {
      const url = res.url();
      if (url.includes('/api/testimonials/agent/')) {
        try {
          const json = await res.json();
          const list = json?.data?.result?.testimonials;
          if (Array.isArray(list)) {
            for (const item of list) {
              const key = `${item.recommendationCustomer}|${item.recommendationDate}`;
              if (!collectedMap.has(key)) {
                collectedMap.set(key, item);
              }
            }
          }
          if (json?.data?.result?.pagination?.totalResults) {
            totalResults = json.data.result.pagination.totalResults;
          }
        } catch (_) {}
      }
    });

    console.log(`🧭 Navigating to profile: ${PROFILE_URL}`);
    await page.goto(PROFILE_URL, {
      waitUntil: 'domcontentloaded',
      timeout: 30000
    });

    console.log('⏳ Waiting for .testimonial-card selector...');
    await page.waitForSelector('.testimonial-card', { timeout: 30000 });
    await new Promise((r) => setTimeout(r, 1500));

    // Handle pagination if needed
    let attempts = 0;
    while (totalResults > 0 && collectedMap.size < totalResults && attempts < 10) {
      attempts++;
      console.log(`📄 Pagination: collected ${collectedMap.size}/${totalResults}, attempt ${attempts}`);

      const nextBtn = await page.$('button[aria-label="click to next page"]');
      if (nextBtn) {
        const isVisible = await nextBtn.isVisible();
        const isEnabled = await nextBtn.isEnabled();
        if (isVisible && isEnabled) {
          await nextBtn.click();
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
      }

      // Fallback to page button
      const nextPageNum = Math.floor(collectedMap.size / 4) + 1;
      const pageBtn = await page.$(`button[aria-label="click to page ${nextPageNum}"]`);
      if (pageBtn) {
        const isVisible = await pageBtn.isVisible();
        if (isVisible) {
          await pageBtn.click();
          await new Promise((r) => setTimeout(r, 2000));
          continue;
        }
      }

      break;
    }

    console.log(`📦 Finished collecting. Total: ${collectedMap.size}, expected: ${totalResults}`);

    if (collectedMap.size === 0 || (totalResults > 0 && collectedMap.size !== totalResults)) {
      throw new Error(`Incomplete reviews collection: got ${collectedMap.size}, expected ${totalResults}`);
    }

    const collected = Array.from(collectedMap.values());
    const testimonials = collected.map((item) => {
      const name = String(item.recommendationCustomer || '');
      const side = normalizeSide(item.reviewerSide);
      const text = String(item.content || '').replace(/\r\n/g, '\n');
      const rawRating = Number(item.rating);
      const stars = Math.min(Math.max(Math.round(rawRating / 20), 1), 5);
      const date = item.recommendationDate;
      const id = stableHash(`${name}|${date}`);

      return {
        id,
        name,
        side,
        text,
        stars,
        date,
        source: 'century21.com'
      };
    });

    // Sorted newest first
    testimonials.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const totalStars = testimonials.reduce((acc, t) => acc + t.stars, 0);
    const average = Number((totalStars / testimonials.length).toFixed(1));

    const meta = {
      count: testimonials.length,
      average,
      sourceUrl: PROFILE_URL,
      syncedAt: new Date().toISOString()
    };

    // Atomic write to src/data/testimonials.json
    const testimonialsTmp = `${testimonialsPath}.tmp`;
    fs.writeFileSync(testimonialsTmp, JSON.stringify(testimonials, null, 2) + '\n', 'utf8');
    fs.renameSync(testimonialsTmp, testimonialsPath);

    // Atomic write to src/data/reviews-meta.json
    const metaTmp = `${reviewsMetaPath}.tmp`;
    fs.writeFileSync(metaTmp, JSON.stringify(meta, null, 2) + '\n', 'utf8');
    fs.renameSync(metaTmp, reviewsMetaPath);

    console.log(`✅ Successfully synced ${testimonials.length} reviews and meta (avg: ${average})`);
  } finally {
    try {
      await browser.close();
    } catch (_) {}
  }
}

async function main() {
  const timeoutMs = 60000;
  let timer;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Reviews sync timed out after ${timeoutMs / 1000}s`)), timeoutMs);
  });

  try {
    await Promise.race([scrapeReviews(), timeoutPromise]);
  } catch (err) {
    console.warn(`⚠️ Reviews sync failed; retaining last-known-good reviews: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
  process.exit(0);
}

main();
