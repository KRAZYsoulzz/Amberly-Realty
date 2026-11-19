/**
 * Amberly CRM end-to-end tests (node:test + playwright-core + system Chrome).
 * Run: npm run test:crm   (starts its own Vite dev server with Supabase disabled)
 * Every flow runs at 390px (phone) and 1440px (desktop) in local-storage demo mode.
 * Screenshots are written to docs/design/shots/.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHOTS = path.join(ROOT, 'docs', 'design', 'shots');
const STORE_KEY = 'amberly_crm_v1';
const VIEWPORTS = [
  { name: 'm390', width: 390, height: 844, mobile: true },
  { name: 'd1440', width: 1440, height: 900, mobile: false },
];

let server = null;
let authServer = null;
let authBaseUrl = '';
let baseUrl = process.env.CRM_BASE_URL || '';
let browser = null;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('No Chrome or Edge found. Set CHROME_PATH.');
  return found;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

/** Second dev server with a fake Supabase URL, only used with Playwright mocks (never a real project). */
async function startAuthServer() {
  if (authBaseUrl) return authBaseUrl;
  const port = await freePort();
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  authServer = spawn(process.execPath, [viteBin, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    env: { ...process.env, VITE_SUPABASE_URL: 'https://crm-test.supabase.co', VITE_SUPABASE_ANON_KEY: 'test-anon-key' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Auth Vite did not start in 40s')), 40000);
    authServer.stdout.on('data', (d) => {
      if (String(d).replace(/\x1b\[[0-9;]*m/g, '').includes('Local:')) {
        clearTimeout(timer);
        resolve();
      }
    });
    authServer.on('exit', (code) => reject(new Error(`Auth Vite exited early (${code})`)));
  });
  authBaseUrl = `http://127.0.0.1:${port}`;
  return authBaseUrl;
}

async function startServer() {
  if (baseUrl) return;
  const port = await freePort();
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  server = spawn(process.execPath, [viteBin, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    // Supabase and external site URL are switched off so demo E2E tests stay fully self-contained.
    env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', VITE_CRM_SITE_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  baseUrl = `http://127.0.0.1:${port}`;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vite did not start in 40s')), 40000);
    server.stdout.on('data', (d) => {
      if (String(d).replace(/\x1b\[[0-9;]*m/g, '').includes('Local:')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.on('exit', (code) => reject(new Error(`Vite exited early (${code})`)));
  });
}

before(async () => {
  await startServer();
  browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox'] });
  fs.mkdirSync(SHOTS, { recursive: true });
});

after(async () => {
  await browser?.close();
  if (server) server.kill();
  if (authServer) authServer.kill();
});

/* ---------- helpers ---------- */

async function openCrm(vp, query = '') {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  await context.route(/supabase\.(co|in)/, (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|manifest|Failed to load resource/i.test(m.text())) errors.push(m.text());
  });
  await page.addInitScript(() => {
    window.__CRM_SUPPRESS_PROTOCOL_NAV__ = true;
  });
  await page.goto(`${baseUrl}/crm${query}`);
  await page.waitForSelector('#crm-view-root > *');
  return { page, context, errors };
}

const readState = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{}'), STORE_KEY);
const clientById = async (page, id) => (await readState(page)).clients.find((c) => c.id === id);
const clientByName = async (page, name) => (await readState(page)).clients.find((c) => c.full_name === name);
const nav = (page, tab) => page.locator(`[data-nav-tab="${tab}"]:visible`).first();
const digits = (s) => String(s || '').replace(/\D/g, '');

async function goTab(page, tab) {
  const direct = nav(page, tab);
  if (await direct.count()) {
    await direct.click();
  } else if (tab === 'archived') {
    await nav(page, 'clients').click();
    await page.waitForFunction(() => document.getElementById('crm-view-root')?.getAttribute('data-view') === 'clients');
    await page.locator('#crm-view-root [data-nav-tab="archived"]:visible').first().click();
  } else {
    throw new Error(`No visible nav control for tab "${tab}"`);
  }
  await page.waitForFunction((t) => document.getElementById('crm-view-root')?.getAttribute('data-view') === t, tab);
}

async function openAddClient(page) {
  const direct = page.locator('#btn-header-add-client:visible, #btn-sidebar-new-client:visible').first();
  if (await direct.count()) {
    await direct.click();
  } else {
    await page.locator('#btn-dock-quick-add:visible').click();
    await page.waitForSelector('#crm-more-dialog[open]');
    await page.locator('#crm-more-dialog [data-open-client-modal]').click();
  }
  await page.waitForSelector('#client-form-dialog[open]');
}

async function setAppStyle(page, style) {
  await page.locator('#btn-open-auth-gate').click();
  await page.waitForSelector('#auth-gate-dialog[open]');
  await page.selectOption('#crm-style-select', style);
  await page.waitForFunction((s) => document.body.getAttribute('data-style') === s, style);
  await page.locator('#auth-gate-dialog [data-close-dialog="auth-gate-dialog"]').first().click();
  await page.waitForFunction(() => !document.querySelector('#auth-gate-dialog[open]'));
}

async function openFilters(page) {
  const toggle = page.locator('#btn-toggle-mobile-filters');
  if (await toggle.isVisible()) {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
}

async function selectProfileTab(page, tabKey) {
  const select = page.locator('#client-profile-dialog #profile-section-select');
  if (await select.count()) {
    await select.selectOption(tabKey);
    await page.waitForFunction(
      (k) => document.querySelector('#client-profile-dialog #profile-section-select')?.value === k,
      tabKey,
    );
    return;
  }
  await page.locator(`#client-profile-dialog [data-profile-tab="${tabKey}"]`).click();
}

async function expandDisclosure(page, selector) {
  const details = page.locator(selector);
  if ((await details.count()) && (await details.evaluate((el) => el.tagName === 'DETAILS' && !el.open))) {
    await details.locator('> summary').click();
    await page.waitForFunction((sel) => Boolean(document.querySelector(sel)?.open), selector);
  }
}

async function openProfile(page, id, tab = 'overview') {
  await page.locator(`[data-client-card-id="${id}"] [data-open-profile]`).first().click();
  await page.waitForSelector('#client-profile-dialog[open]');
  if (tab !== 'overview') await selectProfileTab(page, tab);
}

async function closeToast(page) {
  await page.evaluate(() => {
    const t = document.getElementById('crm-toast');
    if (t) t.hidden = true;
  });
}

/** Tap target problems for everything visible inside `scope` (CSS selector). */
async function tapTargetProblems(page, scope = 'body') {
  return page.evaluate((scopeSel) => {
    const root = document.querySelector(scopeSel);
    if (!root) return ['scope missing'];
    const bad = [];
    const nodes = root.querySelectorAll(
      'button, a[href], select, summary, input:not([type=hidden]):not([type=checkbox]):not([type=radio]), [role=tab]',
    );
    for (const el of nodes) {
      if (el.closest('.crm-sr-only') || el.closest('[hidden]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.closest('dialog:not([open])')) continue;
      if (Math.min(r.width, r.height) < 43.5) {
        bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return bad;
  }, scope);
}

async function layoutChecks(page, label, scope = 'body') {
  const overflow = await page.evaluate((scopeSel) => {
    const de = document.documentElement;
    const root = document.querySelector(scopeSel);
    return {
      page: de.scrollWidth - window.innerWidth,
      scope: root && scopeSel !== 'body' ? root.scrollWidth - root.clientWidth : 0,
    };
  }, scope);
  assert.ok(overflow.page <= 0, `${label}: horizontal page overflow ${overflow.page}px`);
  assert.ok(overflow.scope <= 0, `${label}: horizontal overflow inside ${scope} ${overflow.scope}px`);
  const text = await page.evaluate(() => document.body.innerText);
  assert.ok(!/\uFFFD|Ã.|â€|ðŸ/.test(text), `${label}: mojibake in text`);
  const bad = await tapTargetProblems(page, scope);
  assert.deepEqual(bad, [], `${label}: tap targets under 44px:\n${bad.join('\n')}`);
}

async function shot(page, name, vp, opts = {}) {
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) => {
        if (img.complete) return null;
        img.loading = 'eager'; // lazy images below the fold would never finish otherwise
        return new Promise((r) => { img.onload = img.onerror = r; setTimeout(r, 2500); });
      }),
    ),
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${vp.width}.png`), ...opts });
}

function cardIds(page, scope) {
  return page.$$eval(`${scope} [data-client-card-id]`, (els) => els.map((e) => e.getAttribute('data-client-card-id')));
}


/** Pick a stage from the themed menu on a Clients card, then answer the Move/Cancel confirm. */
async function chooseStage(page, id, label, answer = 'move') {
  const trigger = page.locator(`[data-client-card-id="${id}"] .crm-ms-trigger`).first();
  await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await trigger.click();
  await page.locator('.crm-ms-menu [role=option]', { hasText: new RegExp(`^\\s*${label}`) }).first().click();
  await page.waitForSelector('#crm-confirm-dialog[open]');
  if (answer === 'move') await page.click('#btn-confirm-dialog-accept');
  else await page.locator('#crm-confirm-dialog [data-close-dialog="crm-confirm-dialog"]').last().click();
}

const chicagoDay = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(d);
};

async function nativeSelectsLeft(page) {
  return page.evaluate(() => [...document.querySelectorAll('select')].filter((s) => !s.parentElement?.classList.contains('crm-ms')).map((s) => s.id || s.name));
}

/* ---------- tests ---------- */

for (const vp of VIEWPORTS) {
  describe(`CRM @ ${vp.width}px`, () => {
    it('Today: Pocket Planner spotlight + individual cards, order Overdue > Due today > New leads, Key dates under Recent tours', async () => {
      const { page, context, errors } = await openCrm(vp);
      await shot(page, 'today', vp);
      await shot(page, 'today-full', vp, { fullPage: true });
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'pocket', 'default style is Pocket Planner');
      assert.equal(await page.locator('#crm-filter-section').isHidden(), true, 'filter bar hidden on Pocket Today');
      assert.equal(await page.locator('.crm-hero, .crm-tiles').count(), 0, 'no Classic hero/tiles on Pocket Today');
      assert.equal(await page.locator('.crm-today-main .crm-pk-spotlight').count(), 1, 'Up Next spotlight card renders');
      assert.equal(await page.locator('.crm-pk-spotlight [data-quick-call]').count(), 1, 'spotlight has circular Call button');
      assert.equal(await page.locator('.crm-pk-spotlight [data-snooze-client][data-snooze-days="3"]').count(), 1, 'spotlight has 3d snooze');
      assert.equal(await page.locator('.crm-pk-spotlight [data-open-more]').count(), 1, 'spotlight has More button');
      assert.match(await page.locator('.crm-pk-spotlight [data-open-contact]').textContent(), /^Message /);

      if (vp.mobile) {
        // Mobile Pocket topbar: only Key Dates + Settings visible, zero overlap with brand text.
        assert.equal(await page.locator('.crm-topbar-actions button:visible').count(), 2, 'only 2 mobile topbar icons');
        assert.equal(await page.locator('#btn-header-add-client').isHidden(), true, 'header add button hidden on mobile Pocket');
        const brandBox = await page.locator('.crm-topbar .crm-brand-text-wrap').boundingBox();
        const firstActionBox = await page.locator('.crm-topbar-actions button:visible').first().boundingBox();
        assert.ok(brandBox.x + brandBox.width < firstActionBox.x, `topbar brand (${brandBox.x + brandBox.width}) overlaps actions (${firstActionBox.x})`);
      }

      const order = await page.$$eval('.crm-today-main section.crm-section', (els) => els.map((e) => e.id));
      assert.deepEqual(order, ['crm-sec-overdue', 'crm-sec-due', 'crm-sec-new']);

      // Key dates: a skinny side column under Recent tours (desktop), a compact block after tours (mobile).
      const sideOrder = await page.$$eval('.crm-today-side section.crm-section', (els) => els.map((e) => e.id || e.getAttribute('aria-labelledby')));
      assert.equal(sideOrder.length, 2, `side column sections: ${sideOrder.join(',')}`);
      assert.equal(sideOrder[1], 'crm-sec-keydates');
      assert.equal(await page.locator('.crm-today-main #crm-sec-keydates').count(), 0, 'key dates are not in the main column');
      const tours = await page.locator('.crm-today-side section.crm-section').first().boundingBox();
      const kdBox = await page.locator('#crm-sec-keydates').boundingBox();
      assert.ok(kdBox.y > tours.y + tours.height - 2, 'key dates sit below Recent tours');
      assert.ok(await page.locator('#crm-sec-keydates .crm-kd-row').count() >= 1, 'key date rows render');
      const mainBox = await page.locator('.crm-today-main').boundingBox();
      if (vp.mobile) {
        assert.ok(kdBox.y > mainBox.y + mainBox.height - 2, 'on mobile the block comes after the main sections');
        assert.ok(kdBox.width > 300, 'mobile block is full width');
      } else {
        assert.ok(kdBox.x > mainBox.x + mainBox.width - 2, 'desktop: side column sits right of main');
        assert.ok(kdBox.width <= 380, `skinny column, got ${Math.round(kdBox.width)}px`);
      }

      const ids = await cardIds(page, '.crm-today-main');
      assert.ok(ids.length >= 5, 'expected several Today cards');
      assert.equal(await page.locator('.crm-today-main .crm-pk-card').count(), ids.length - 1, 'every remaining contact has its own .crm-pk-card');
      assert.equal(new Set(ids).size, ids.length, `a client appears twice on Today: ${ids.join(',')}`);

      // Merged section: the old "Inquiries" section is gone.
      const headings = await page.$$eval('.crm-today-main .crm-h2, .crm-today-main .crm-pk-sec-title', (els) => els.map((e) => e.textContent));
      assert.ok(!headings.some((h) => /inquir/i.test(h)), 'Inquiries section should be merged into New leads');

      // Precedence: Sarah is overdue AND has a birthday soon. She sits in Overdue with a key date chip.
      assert.equal(await page.locator('#crm-sec-overdue [data-client-card-id="demo-client-sarah-jenkins"]').count(), 1);
      assert.equal(await page.locator('#crm-sec-keydates [data-client-card-id="demo-client-sarah-jenkins"]').count(), 0);
      const allToday = await cardIds(page, '.crm-today-main, .crm-today-side');
      assert.equal(new Set(allToday).size, allToday.length, 'no client in two Today sections');
      assert.match(await page.locator('#crm-sec-overdue [data-client-card-id="demo-client-sarah-jenkins"] .crm-keychip').first().textContent(), /birthday/i);
      // A never-contacted lead sits in New leads, not Due today.
      assert.equal(await page.locator('#crm-sec-new [data-client-card-id="demo-client-tanner-rawlins"]').count(), 1);
      assert.equal(await page.locator('#crm-sec-due [data-client-card-id="demo-client-tanner-rawlins"]').count(), 0);

      // Seeded archived client is never on Today.
      assert.ok(!ids.includes('demo-client-logan-whitaker'));

      // No greeting lines like "Time to say hi to ...", no emoji.
      const text = await page.evaluate(() => document.body.innerText);
      assert.ok(!/time to say hi/i.test(text));
      assert.ok(!/\p{Extended_Pictographic}/u.test(text), 'emoji found in page text');

      // Archive a client from its card menu and confirm they leave Today.
      const victim = ids[0];
      await page.locator(`.crm-today-main [data-client-card-id="${victim}"] [data-open-more]`).first().click();
      await page.locator('#crm-more-dialog [data-archive-client]').click();
      await page.fill('#archive-reason-input', 'Bought elsewhere');
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction((id) => !document.querySelector(`.crm-today-main [data-client-card-id="${id}"]`), victim);
      const after = await cardIds(page, '.crm-today-main');
      assert.ok(!after.includes(victim));
      assert.equal(new Set(after).size, after.length);

      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Contact: one button, chooser with tel/sms/mailto, each auto-logs the contact', async () => {
      const { page, context } = await openCrm(vp);
      const id = 'demo-client-sarah-jenkins';
      const client = await clientById(page, id);
      const card = page.locator(`.crm-today-main [data-client-card-id="${id}"]`).first();
      assert.equal(await card.locator('[data-open-contact]').count(), 1, 'exactly one Contact button per card');
      assert.equal(await card.locator('a[href^="tel:"], a[href^="sms:"], a[href^="mailto:"]').count(), 0);

      await card.locator('[data-open-contact]').click();
      await page.waitForSelector('#crm-contact-dialog[open]');
      await shot(page, 'contact-chooser', vp);
      await layoutChecks(page, 'contact chooser', '#crm-contact-dialog');

      const hrefs = {
        call: await page.getAttribute('#crm-contact-dialog [data-contact-row="call"]', 'href'),
        text: await page.getAttribute('#crm-contact-dialog [data-contact-row="text"]', 'href'),
        email: await page.getAttribute('#crm-contact-dialog [data-contact-row="email"]', 'href'),
      };
      assert.equal(digits(hrefs.call), digits(client.phone));
      assert.ok(hrefs.call.startsWith('tel:'));
      assert.ok(hrefs.text.startsWith('sms:'));
      assert.equal(digits(hrefs.text), digits(client.phone));
      assert.equal(hrefs.email, `mailto:${client.email}`);

      const openContactFor = async () => {
        if (!(await page.locator(`[data-client-card-id="${id}"] [data-open-contact]`).count())) {
          await goTab(page, 'clients');
        }
        await page.locator(`[data-client-card-id="${id}"] [data-open-contact]`).first().click();
        await page.waitForSelector('#crm-contact-dialog[open]');
      };

      for (const channel of ['call', 'text', 'email']) {
        const before = (await readState(page)).contact_logs.filter((l) => l.client_id === id && l.channel === channel).length;
        if (!(await page.locator('#crm-contact-dialog[open]').count())) {
          await openContactFor();
        }
        const t0 = Date.now();
        await page.locator(`#crm-contact-dialog [data-contact-row="${channel}"]`).click();
        await page.waitForFunction(
          ([k, cid, ch, n]) => JSON.parse(localStorage.getItem(k)).contact_logs.filter((l) => l.client_id === cid && l.channel === ch).length > n,
          [STORE_KEY, id, channel, before],
        );
        const logs = (await readState(page)).contact_logs
          .filter((l) => l.client_id === id && l.channel === channel)
          .sort((a, b) => String(b.contacted_at).localeCompare(String(a.contacted_at)));
        const stamp = Date.parse(logs[0].contacted_at);
        assert.ok(Math.abs(stamp - Date.now()) < 15000 && stamp > t0 - 15000, `${channel} log timestamp is current`);
        await closeToast(page);
      }
      assert.equal(await page.locator('#crm-contact-dialog[open]').count(), 0, 'chooser closes after a choice');
      const touched = await clientById(page, id);
      const latest = (await readState(page)).contact_logs
        .filter((l) => l.client_id === id)
        .map((l) => Date.parse(l.contacted_at))
        .sort((a, b) => b - a)[0];
      assert.ok(Math.abs(Date.parse(touched.last_contacted_at) - latest) < 2000, 'last_contacted_at follows the log');
      assert.equal(touched.has_unread_lead, false);

      // No email on file: the Email row is disabled.
      await page.evaluate((k) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.clients.find((c) => c.id === 'demo-client-sarah-jenkins').email = '';
        localStorage.setItem(k, JSON.stringify(s));
      }, STORE_KEY);
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      await openContactFor();
      assert.equal(await page.locator('#crm-contact-dialog [data-contact-row="email"].is-disabled').count(), 1);
      await page.keyboard.press('Escape');
      await page.evaluate((k) => {
        const s = JSON.parse(localStorage.getItem(k));
        const c = s.clients.find((x) => x.id === 'demo-client-sarah-jenkins');
        c.email = 'sarah@example.com';
        c.phone = '';
        localStorage.setItem(k, JSON.stringify(s));
      }, STORE_KEY);
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      await openContactFor();
      assert.equal(await page.locator('#crm-contact-dialog [data-contact-row="call"].is-disabled').count(), 1);
      assert.equal(await page.locator('#crm-contact-dialog [data-contact-row="text"].is-disabled').count(), 1);
      assert.match(await page.locator('#crm-contact-dialog [data-contact-row="call"]').textContent(), /No phone/);
      await context.close();
    });

    it('Looking for / Must-haves: collapsed by default, expand, stay open after a re-render', async () => {
      const { page, context } = await openCrm(vp);
      await goTab(page, 'clients');
      const card = page.locator('[data-client-card-id][data-collapsible]').first();
      await card.click({ position: { x: 12, y: 12 } });
      await page.waitForTimeout(150);
      assert.equal(await page.locator('details.crm-details[open]').count(), 0, 'all collapsed at start');
      const looking = card.locator('details[data-details-key$=":looking"]').first();
      const key = await looking.getAttribute('data-details-key');
      assert.ok((await looking.locator('.crm-details-body').textContent()).trim().length > 0, 'info kept inside');
      await looking.locator('summary').click();
      assert.equal(await page.locator(`details[data-details-key="${key}"]`).first().getAttribute('open') !== null, true);
      const must = card.locator('details[data-details-key$=":must"]').first();
      if (await must.count()) await must.locator('summary').click();

      // Re-render via search and clear.
      await page.fill('#crm-search-input', 'a');
      await page.fill('#crm-search-input', '');
      assert.notEqual(await page.locator(`details[data-details-key="${key}"]`).first().getAttribute('open'), null, 'stays open');
      // Collapse again.
      await page.locator(`details[data-details-key="${key}"] summary`).first().click();
      assert.equal(await page.locator(`details[data-details-key="${key}"]`).first().getAttribute('open'), null);
      await context.close();
    });

    it('Pipeline: 5 stages, filters update the board, counts match the cards', async () => {
      const { page, context } = await openCrm(vp);
      await goTab(page, 'pipeline');
      const stageKeys = ['lead', 'touring', 'offer', 'under_contract', 'closed'];

      const boardCounts = async () => {
        const counts = {};
        for (const key of stageKeys) {
          if (vp.mobile) {
            const tab = page.locator(`.crm-stage-tab[data-mobile-stage-tab="${key}"]`);
            if (!(await tab.count())) { counts[key] = { badge: 0, cards: 0 }; continue; }
            await tab.click();
            counts[key] = {
              badge: Number(await page.locator(`.crm-stage-tab[data-mobile-stage-tab="${key}"] [data-stage-count]`).textContent()),
              cards: await page.locator('.crm-mobile-pipeline-list [data-client-card-id]').count(),
            };
          } else {
            const col = page.locator(`.crm-kcol[data-kanban-col="${key}"]`);
            counts[key] = col.count ? { badge: (await col.count()) ? Number(await col.locator('[data-stage-count]').textContent()) : 0, cards: await col.locator('.crm-kcard').count() } : { badge: 0, cards: 0 };
          }
        }
        return counts;
      };

      if (vp.mobile) assert.equal(await page.locator('.crm-stage-tab').count(), 5);
      else assert.equal(await page.locator('.crm-kcol').count(), 5);
      const labels = await page.$$eval(vp.mobile ? '.crm-stage-tab' : '.crm-kcol-title', (els) => els.map((e) => e.textContent.trim()));
      assert.ok(!labels.some((l) => /lost|archiv/i.test(l)), 'no Lost/Archived stage on the board');

      let counts = await boardCounts();
      for (const [k, v] of Object.entries(counts)) assert.equal(v.badge, v.cards, `${k}: badge ${v.badge} vs cards ${v.cards}`);
      const baseTotal = Object.values(counts).reduce((n, v) => n + v.cards, 0);
      const state = await readState(page);
      assert.equal(baseTotal, state.clients.filter((c) => stageKeys.includes(c.stage)).length, 'the Buyers board holds the buyer stages');

      // Search narrows the board.
      await page.fill('#crm-search-input', 'Sarah');
      counts = await boardCounts();
      assert.equal(Object.values(counts).reduce((n, v) => n + v.cards, 0), 1);
      for (const v of Object.values(counts)) assert.equal(v.badge, v.cards);
      await page.fill('#crm-search-input', '');

      // Stage filter.
      await openFilters(page);
      await page.selectOption('#crm-filter-stage', 'touring');
      counts = await boardCounts();
      const touringExpected = state.clients.filter((c) => c.stage === 'touring').length;
      assert.equal(counts.touring.cards, touringExpected);
      assert.equal(counts.touring.badge, touringExpected);
      for (const key of stageKeys.filter((k) => k !== 'touring')) {
        assert.equal(counts[key].cards, 0, `${key} hidden by stage filter`);
      }
      await page.selectOption('#crm-filter-stage', 'all');

      // Overdue toggle.
      await page.click('#btn-filter-overdue-toggle');
      counts = await boardCounts();
      const total = Object.values(counts).reduce((n, v) => n + v.cards, 0);
      assert.ok(total > 0 && total < baseTotal, `overdue filter narrowed the board (${total} of ${baseTotal})`);
      for (const v of Object.values(counts)) assert.equal(v.badge, v.cards);
      await page.click('#btn-filter-overdue-toggle');

      // Price and area filters change the board too.
      await page.selectOption('#crm-filter-price', 'under300');
      counts = await boardCounts();
      const underTotal = Object.values(counts).reduce((n, v) => n + v.cards, 0);
      assert.ok(underTotal < baseTotal);
      for (const v of Object.values(counts)) assert.equal(v.badge, v.cards);
      await page.selectOption('#crm-filter-price', 'all');
      await page.selectOption('#crm-filter-area', 'Northfield');
      counts = await boardCounts();
      const aledoTotal = Object.values(counts).reduce((n, v) => n + v.cards, 0);
      assert.ok(aledoTotal > 0 && aledoTotal < baseTotal);
      for (const v of Object.values(counts)) assert.equal(v.badge, v.cards);
      await page.click('#btn-clear-filters');
      counts = await boardCounts();
      assert.equal(Object.values(counts).reduce((n, v) => n + v.cards, 0), baseTotal);

      if (vp.mobile) {
        await page.locator('.crm-stage-tab[data-mobile-stage-tab="lead"]').click();
        assert.ok(await page.locator('.crm-mobile-pipeline-list .crm-pk-pipe-card').count() >= 1, 'mobile Pocket pipeline cards render');
        assert.ok(await page.locator('.crm-pk-pipe-card [data-open-contact]').count() >= 1, 'Pocket pipeline card has Contact');
        assert.ok(await page.locator('.crm-pk-pipe-card [data-advance-stage]').count() >= 1, 'Pocket pipeline card has Advance button');
      } else {
        assert.ok(await page.locator('.crm-kanban .crm-kcard.is-pocket').count() >= 1, 'desktop Pocket Kanban cards render');
        assert.ok(await page.locator('.crm-kcard.is-pocket [data-advance-stage]').count() >= 1, 'desktop Pocket Kanban card has Advance button');
      }
      await shot(page, 'pipeline', vp);
      await context.close();
    });

    it('Lost / Archived: own section, archive with reason, search, restore', async () => {
      const { page, context } = await openCrm(vp);
      await goTab(page, 'archived');
      // Seeded archived client shows with reason and date.
      let row = page.locator('[data-archived-client-id="demo-client-logan-whitaker"]');
      assert.equal(await row.count(), 1);
      assert.ok((await row.textContent()).length > 20);
      await shot(page, 'archived', vp);
      await layoutChecks(page, 'archived', '#crm-view-root');

      // Archive Sarah from her profile, with a reason.
      await goTab(page, 'clients');
      const id = 'demo-client-sarah-jenkins';
      const before = await clientById(page, id);
      await openProfile(page, id);
      await page.locator('#client-profile-dialog [data-archive-client]').click();
      await page.waitForSelector('#crm-confirm-dialog[open]');
      await page.check('#crm-confirm-dialog input[value="lost"]', { force: true });
      await page.fill('#archive-reason-input', 'Moved to Austin');
      await shot(page, 'archive-confirm', vp);
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction(() => !document.querySelector('#client-profile-dialog[open]'));
      const archived = await clientById(page, id);
      assert.equal(archived.stage, 'lost_archived');
      assert.equal(archived.archive_note, 'Moved to Austin');
      assert.equal(archived.archive_reason, 'lost');
      assert.ok(archived.archived_at);

      // The archived profile shows a read-only badge and Restore.
      await goTab(page, 'archived');
      await page.locator(`[data-archived-client-id="${id}"] [data-open-profile]`).first().click();
      await page.waitForSelector('#client-profile-dialog[open]');
      const metaRow = page.locator('#client-profile-dialog .crm-profile-meta-row');
      assert.equal(await metaRow.locator('.crm-profile-restore-btn[data-restore-client]').count(), 1);
      assert.equal(await page.locator('#client-profile-dialog #profile-stage-select').count(), 0);
      assert.match(await metaRow.textContent(), /Lost/);
      await page.click('#client-profile-dialog [data-close-dialog="client-profile-dialog"]');

      // Off the clients list and the board.
      assert.equal(await page.locator(`#crm-view-root [data-client-card-id="${id}"]`).count(), 0);
      await goTab(page, 'pipeline');
      assert.equal(await page.locator(`#crm-view-root [data-client-card-id="${id}"]`).count(), 0);

      await goTab(page, 'archived');
      row = page.locator(`[data-archived-client-id="${id}"]`);
      assert.equal(await row.count(), 1);
      const rowText = await row.textContent();
      assert.match(rowText, /Moved to Austin/);
      assert.match(rowText, /20\d\d|\w{3} \d{1,2}/, 'shows a date');

      // Search.
      await page.fill('#crm-archived-search', 'austin');
      assert.equal(await page.locator('#crm-archived-list [data-archived-client-id]').count(), 1);
      await page.fill('#crm-archived-search', 'zzzz');
      assert.equal(await page.locator('#crm-archived-list [data-archived-client-id]').count(), 0);
      await page.fill('#crm-archived-search', 'Sarah');
      assert.equal(await page.locator('#crm-archived-list [data-archived-client-id]').count(), 1);

      // Archived never in Today.
      await goTab(page, 'today');
      assert.equal(await page.locator(`[data-client-card-id="${id}"]`).count(), 0);
      await goTab(page, 'archived');
      await page.fill('#crm-archived-search', 'Sarah');

      // Restore.
      await page.locator(`[data-archived-client-id="${id}"] [data-restore-client]`).click();
      await page.waitForFunction((cid) => !document.querySelector(`[data-archived-client-id="${cid}"]`), id);
      const restored = await clientById(page, id);
      assert.equal(restored.stage, before.stage, 'back to the earlier stage');
      assert.equal(restored.archive_note, null);
      const op = (await readState(page)).dirtyOps.find((o) => o.table === 'clients' && o.recordId === id);
      assert.equal(op?.payload?._clear_archive, true, 'restore queues explicit nulls for the archive columns');
      await goTab(page, 'pipeline');
      assert.equal(await page.locator(`#crm-view-root [data-client-card-id="${id}"]`).count() > 0, true);
      await context.close();
    });

    it('Liked houses: add from listings, typed address, link rules, edit, remove, persistence', async () => {
      const { page, context } = await openCrm(vp);
      await goTab(page, 'clients');
      const id = 'demo-client-garrett-boone';
      await openProfile(page, id, 'liked');
      const list = page.locator('#client-profile-dialog .crm-liked');
      const start = await list.count();

      // 1. Amberly listing from the picker.
      await page.click('#client-profile-dialog [data-open-liked]');
      await page.waitForSelector('#liked-form-dialog[open]');
      const firstListingValue = await page.$eval('#lf-listing option:nth-child(2)', (o) => o.value);
      await page.selectOption('#lf-listing', firstListingValue);
      const filled = await page.inputValue('#lf-address');
      assert.ok(filled.length > 5, 'address filled from the listing');
      await page.fill('#lf-note', 'Great kitchen');
      await page.click('#btn-save-liked');
      await page.waitForFunction((n) => document.querySelectorAll('#client-profile-dialog .crm-liked').length === n, start + 1);
      const amberlyLink = await list.first().locator('a.crm-addr-link').getAttribute('href');
      assert.match(amberlyLink, /^\/listings\/[^/]+\/$/, 'her own listing links to her site');

      // 2. Typed address with a link.
      await page.click('#client-profile-dialog [data-open-liked]');
      await page.fill('#lf-address', '88 Maple Bend Rd, Aledo, TX');
      await page.fill('#lf-link', 'https://example.com/listing/88-maple');
      await page.fill('#lf-note', 'Big shop out back');
      await page.click('#btn-save-liked');
      await page.waitForFunction((n) => document.querySelectorAll('#client-profile-dialog .crm-liked').length === n, start + 2);
      const typed = page.locator('#client-profile-dialog .crm-liked', { hasText: '88 Maple Bend Rd' });
      assert.equal(await typed.locator('a.crm-addr-link').getAttribute('href'), 'https://example.com/listing/88-maple');
      assert.equal(await typed.locator('a.crm-addr-link').getAttribute('target'), '_blank');
      assert.match(await typed.textContent(), /Big shop out back/);

      // 3. Typed address without a link.
      await page.click('#client-profile-dialog [data-open-liked]');
      await page.fill('#lf-address', '12 Cedar Ln, Weatherford, TX');
      await page.click('#btn-save-liked');
      await page.waitForFunction((n) => document.querySelectorAll('#client-profile-dialog .crm-liked').length === n, start + 3);
      const noLink = page.locator('#client-profile-dialog .crm-liked', { hasText: '12 Cedar Ln' });
      assert.match(await noLink.locator('a.crm-addr-link').getAttribute('href'), /^https:\/\/www\.google\.com\/maps\//);

      // 4. Bad link is rejected.
      await page.click('#client-profile-dialog [data-open-liked]');
      await page.fill('#lf-address', '1 Bad Link Way');
      await page.fill('#lf-link', 'javascript:alert(1)');
      await page.click('#btn-save-liked');
      await page.waitForSelector('#lf-error:not([hidden])');
      assert.match(await page.textContent('#lf-error'), /http/i);
      assert.equal(await page.locator('#liked-form-dialog[open]').count(), 1, 'form stays open');
      await shot(page, 'liked-form', vp);
      await layoutChecks(page, 'liked form', '#liked-form-dialog');
      await page.click('#liked-form-dialog [data-close-dialog="liked-form-dialog"]');

      // 5. Edit the note.
      await typed.locator('[data-edit-liked]').click();
      await page.waitForSelector('#liked-form-dialog[open]');
      assert.equal(await page.inputValue('#lf-address'), '88 Maple Bend Rd, Aledo, TX');
      await page.fill('#lf-note', 'Big shop and a pond');
      await page.click('#btn-save-liked');
      await page.waitForFunction(() => /Big shop and a pond/.test(document.querySelector('#client-profile-dialog').textContent));

      // 6. Survives reload.
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      await goTab(page, 'clients');
      await openProfile(page, id, 'liked');
      assert.equal(await page.locator('#client-profile-dialog .crm-liked').count(), start + 3);
      assert.match(await page.locator('#client-profile-dialog').textContent(), /Big shop and a pond/);

      // 7. Remove with confirm (cancel first, then confirm).
      const target = page.locator('#client-profile-dialog .crm-liked', { hasText: '12 Cedar Ln' });
      await target.locator('[data-delete-liked]').click();
      await page.waitForSelector('#crm-confirm-dialog[open]');
      await page.click('#crm-confirm-dialog [data-close-dialog="crm-confirm-dialog"]');
      assert.equal(await page.locator('#client-profile-dialog .crm-liked').count(), start + 3, 'cancel keeps it');
      await target.locator('[data-delete-liked]').click();
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction((n) => document.querySelectorAll('#client-profile-dialog .crm-liked').length === n, start + 2);
      const stored = (await readState(page)).liked_houses.filter((h) => h.client_id === id);
      assert.equal(stored.length, start + 2);
      await context.close();
    });

    it('Add and edit client: saves and survives reload', async () => {
      const { page, context } = await openCrm(vp);
      await openAddClient(page);
      const stageOptions = await page.$$eval('#cf-stage option', (o) => o.map((x) => x.value));
      assert.deepEqual(stageOptions, ['lead', 'touring', 'offer', 'under_contract', 'closed']);
      await shot(page, 'client-form', vp);
      await layoutChecks(page, 'client form', '#client-form-dialog');
      await page.fill('#cf-full-name', 'Piper Testwell');
      await page.fill('#cf-phone', '(682) 555-0177');
      await page.fill('#cf-email', 'piper@example.com');
      await page.fill('#cf-min-price', '300000');
      await page.fill('#cf-max-price', '400000');
      await page.fill('#cf-must-haves', 'Fenced yard, Workshop');
      await page.click('#btn-save-client-submit');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      let saved = await clientByName(page, 'Piper Testwell');
      assert.ok(saved, 'client stored');
      assert.equal(saved.email, 'piper@example.com');
      assert.deepEqual(saved.must_haves, ['Fenced yard', 'Workshop']);

      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      await goTab(page, 'clients');
      assert.equal(await page.locator('#crm-view-root', { hasText: 'Piper Testwell' }).count(), 1);

      // Edit phone.
      await openProfile(page, saved.id);
      await page.locator('#client-profile-dialog [data-edit-client]').click();
      await page.waitForSelector('#client-form-dialog[open]');
      assert.equal(await page.inputValue('#cf-full-name'), 'Piper Testwell');
      await page.fill('#cf-phone', '(682) 555-0188');
      await page.click('#btn-save-client-submit');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      saved = await clientByName(page, 'Piper Testwell');
      assert.equal(digits(saved.phone), '6825550188');
      assert.equal((await readState(page)).clients.filter((c) => c.full_name === 'Piper Testwell').length, 1);
      await context.close();
    });

    it('Layout: every screen has no overflow, no mojibake, 44px tap targets (screenshots saved)', async () => {
      const { page, context, errors } = await openCrm(vp);
      for (const tab of ['today', 'pipeline', 'clients', 'showings', 'keydates', 'archived']) {
        await goTab(page, tab);
        await openFilters(page);
        await layoutChecks(page, `${tab} @${vp.width}`, '#crm-view-root');
        // Shell controls too.
        const shellBad = await tapTargetProblems(page, vp.mobile ? '.crm-bottom-nav' : '.crm-sidebar');
        assert.deepEqual(shellBad, [], `nav tap targets: ${shellBad.join('; ')}`);
        const topBad = await tapTargetProblems(page, '.crm-topbar');
        assert.deepEqual(topBad, [], `topbar tap targets: ${topBad.join('; ')}`);
        if (tab !== 'today' && tab !== 'pipeline' && tab !== 'archived') await shot(page, tab, vp);
      }
      // Dialogs.
      await goTab(page, 'clients');
      await openProfile(page, 'demo-client-mason-sterling');
      assert.equal(await page.locator('#client-profile-dialog #profile-section-select').count(), 1, 'Pocket profile uses section dropdown');
      assert.equal(await page.locator('#followup-panel[open], #photo-panel[open]').count(), 0, 'disclosures start collapsed');
      await layoutChecks(page, 'profile overview collapsed', '#client-profile-dialog');
      await shot(page, 'profile-overview', vp);
      await expandDisclosure(page, '#followup-panel');
      assert.equal(await page.locator('#fu-repeat-panel[open]').count(), 0, 'repeating schedule starts collapsed');
      await expandDisclosure(page, '#fu-repeat-panel');
      await expandDisclosure(page, '#photo-panel');
      await layoutChecks(page, 'profile overview expanded', '#client-profile-dialog');
      for (const tab of ['notes', 'logs', 'showings', 'liked', 'keydates']) {
        await selectProfileTab(page, tab);
        await layoutChecks(page, `profile ${tab}`, '#client-profile-dialog');
      }
      await selectProfileTab(page, 'liked');
      await shot(page, 'profile-liked', vp);
      await page.click('#client-profile-dialog [data-close-dialog="client-profile-dialog"]');
      await page.locator('[data-open-more]').first().click();
      await page.waitForSelector('#crm-more-dialog[open]');
      await layoutChecks(page, 'more sheet', '#crm-more-dialog');
      await shot(page, 'more-sheet', vp);
      await page.click('#crm-more-dialog [data-close-dialog="crm-more-dialog"]');
      if (vp.mobile) {
        await page.locator('#btn-dock-quick-add:visible').click();
        await page.waitForSelector('#crm-more-dialog[open]');
        await layoutChecks(page, 'quick add sheet', '#crm-more-dialog');
        await page.locator('#crm-more-dialog [data-open-client-modal]').click();
        await page.waitForSelector('#client-form-dialog[open]');
      } else {
        await openAddClient(page);
      }
      await page.click('#client-form-dialog [data-close-dialog="client-form-dialog"]');
      await page.locator('#btn-open-auth-gate').click();
      await page.waitForSelector('#auth-gate-dialog[open]');
      await layoutChecks(page, 'auth dialog', '#auth-gate-dialog');
      await page.click('#auth-gate-dialog [data-close-dialog="auth-gate-dialog"]');
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Regression: URL params, outcome bar and undo, notes, showing auto-advance', async () => {
      let h = await openCrm(vp, '?tab=pipeline');
      assert.equal(await h.page.locator('#crm-view-root').getAttribute('data-view'), 'pipeline');
      await h.context.close();
      h = await openCrm(vp, '?tab=archived');
      assert.equal(await h.page.locator('#crm-view-root').getAttribute('data-view'), 'archived');
      await h.context.close();
      h = await openCrm(vp, '?action=new-showing');
      await h.page.waitForSelector('#showing-form-dialog[open]');
      await h.context.close();
      h = await openCrm(vp, '?login=1');
      await h.page.waitForSelector('#auth-gate-dialog[open]');
      await h.context.close();

      const { page, context } = await openCrm(vp);
      const id = 'demo-client-colton-mercer';

      // Outcome bar + undo.
      await page.locator(`.crm-today-main [data-client-card-id="${id}"] [data-open-contact]`).first().click();
      await page.locator('#crm-contact-dialog [data-contact-row="text"]').click();
      await page.waitForSelector('#crm-quick-outcome-bar:not([hidden])');
      await page.locator('#crm-quick-outcome-bar [data-quick-log-outcome="Left Voicemail"]').click();
      let logs = (await readState(page)).contact_logs.filter((l) => l.client_id === id && l.channel === 'text');
      assert.equal(logs.sort((a, b) => String(b.contacted_at).localeCompare(String(a.contacted_at)))[0].outcome, 'Left Voicemail');
      const nLogs = (await readState(page)).contact_logs.length;
      await page.locator('#crm-quick-outcome-bar [data-quick-log-undo]').click();
      assert.equal((await readState(page)).contact_logs.length, nLogs - 1);
      await closeToast(page);

      // Notes: add and delete.
      await openProfile(page, id, 'notes');
      await page.fill('#profile-note-input', 'Wants a bigger pantry');
      await page.locator('#profile-note-form button[type="submit"]').click();
      await page.waitForFunction(() => /Wants a bigger pantry/.test(document.querySelector('#client-profile-dialog').textContent));
      await page.locator('#client-profile-dialog .crm-card', { hasText: 'Wants a bigger pantry' }).locator('[data-delete-note]').click();
      await page.waitForFunction(() => !/Wants a bigger pantry/.test(document.querySelector('#client-profile-dialog').textContent));
      // Manual log from the profile.
      await selectProfileTab(page, 'logs');
      await page.selectOption('#log-channel-select', 'email');
      await page.fill('#log-note-input', 'Sent comps');
      await page.locator('#profile-log-form button[type="submit"]').click();
      await page.waitForFunction(() => /Sent comps/.test(document.querySelector('#client-profile-dialog').textContent));
      await page.click('#client-profile-dialog [data-close-dialog="client-profile-dialog"]');

      // Showing auto-advances a lead to Touring.
      const lead = 'demo-client-tanner-rawlins';
      assert.equal((await clientById(page, lead)).stage, 'lead');
      await page.locator(`.crm-today-main [data-client-card-id="${lead}"] [data-open-more]`).first().click();
      await page.locator('#crm-more-dialog [data-open-new-showing]').click();
      await page.waitForSelector('#showing-form-dialog[open]');
      assert.equal(await page.inputValue('#sf-client-id'), lead);
      await page.locator('#showing-form-dialog button[type="submit"]').click();
      await page.waitForFunction(() => !document.querySelector('#showing-form-dialog[open]'));
      assert.equal((await clientById(page, lead)).stage, 'touring');
      await context.close();
    });

    it('Regression: closing confetti + anniversary, key dates, demo wipe/reset, lead bridge dedupe', async () => {
      const { page, context } = await openCrm(vp);
      const id = 'demo-client-mason-sterling';
      await goTab(page, 'clients');
      await chooseStage(page, id, 'Closed');
      await page.waitForFunction(() => /Closed/.test(document.getElementById('crm-toast').textContent));
      assert.equal((await clientById(page, id)).stage, 'closed');
      const kd = (await readState(page)).key_dates.filter((k) => k.client_id === id && k.date_type === 'closing_anniversary');
      assert.equal(kd.length, 1, 'anniversary created');
      assert.equal(await page.locator('#crm-confetti-canvas').count(), 1, 'confetti canvas created');
      // Closing asks for the purchased home; skipping keeps everything else the same.
      await page.waitForSelector('#purchased-dialog[open]');
      await page.locator('#purchased-dialog [data-close-dialog="purchased-dialog"]').last().click();
      await page.waitForFunction(() => !document.querySelector('#purchased-dialog[open]'));

      // Add a key date from the profile.
      await openProfile(page, id, 'keydates');
      await page.click('#client-profile-dialog [data-open-new-keydate]');
      await page.waitForSelector('#keydate-form-dialog[open]');
      await page.fill('#kf-label', 'Pool opening');
      await page.locator('#keydate-form-dialog button[type="submit"]').click();
      await page.waitForFunction(() => /Pool opening/.test(document.querySelector('#client-profile-dialog').textContent));
      await page.click('#client-profile-dialog [data-close-dialog="client-profile-dialog"]');

      // Wipe and reset demo data.
      await page.locator('#btn-wipe-demo').click();
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction(() => /Demo wiped/.test(document.getElementById('crm-demo-banner-text').textContent));
      assert.equal((await readState(page)).clients.filter((c) => c.is_demo).length, 0);
      await page.locator('#btn-reset-demo').click();
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).clients.some((c) => c.is_demo), STORE_KEY);

      // Lead bridge: same email twice makes one client.
      const results = await page.evaluate(async () => {
        const mod = await import('/src/js/crm/lead-bridge.js');
        const a = await mod.captureWebsiteLead({ name: 'Bridge Tester', email: 'bridge@example.com', inquiryType: 'Buying' });
        const b = await mod.captureWebsiteLead({ name: 'Bridge Tester', email: 'BRIDGE@example.com', inquiryType: 'Buying' });
        return { a: a.persistedLocal, b: b.persistedLocal, dup: b.deduplicated };
      });
      assert.equal(results.a, true);
      assert.equal(results.dup, true);
      assert.equal((await readState(page)).clients.filter((c) => /bridge@example.com/i.test(c.email || '')).length, 1);
      await context.close();
    });

    it('Snooze from the card menu takes the client out of follow-ups for 3 days', async () => {
      const { page, context } = await openCrm(vp);
      const card = page.locator('#crm-sec-overdue [data-client-card-id]').first();
      const id = await card.getAttribute('data-client-card-id');
      await card.locator('[data-open-more]').click();
      await page.locator('#crm-more-dialog [data-snooze-client][data-snooze-days="3"]').click();
      const c = await clientById(page, id);
      assert.ok(c.snoozed_until, 'snoozed_until set');
      assert.equal(await page.locator(`#crm-sec-overdue [data-client-card-id="${id}"], #crm-sec-due [data-client-card-id="${id}"]`).count(), 0, 'out of follow-ups');
      await context.close();
    });

    it('Appearance & backup: Safe View removed, Pocket Planner <-> Classic style switch works, export downloads a backup', async () => {
      const { page, context } = await openCrm(vp);
      // Safe View controls are completely gone from header, sidebar, and Settings.
      assert.equal(await page.locator('#btn-header-safe-view, #btn-sidebar-safe-view, #btn-auth-safe-view').count(), 0, 'no Safe View buttons');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'pocket');

      // Switch to Classic in Settings -> Appearance -> App style.
      await setAppStyle(page, 'classic');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'classic');
      assert.equal(await page.locator('.crm-hero').count(), 1, 'Classic hero renders');
      assert.equal(await page.locator('.crm-tiles .crm-tile').count(), 4, 'Classic 4 stat tiles render');
      assert.equal(await page.locator('#crm-filter-section').isVisible(), true, 'filter bar visible on Classic Today');
      assert.equal(await page.locator('#crm-pocket-arch-strip').isVisible(), false, 'Pocket arch strip hidden in Classic');
      await layoutChecks(page, 'classic today', '#crm-view-root');

      // Style preference persists across reload.
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'classic');

      // Switch back to Pocket Planner cleanly.
      await setAppStyle(page, 'pocket');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'pocket');
      assert.equal(await page.locator('.crm-pk-spotlight').count(), 1, 'Pocket spotlight restored');
      assert.equal(await page.locator('#crm-filter-section').isHidden(), true, 'filter bar hidden on Pocket Today');

      // Settings still has no Safe View control, updates Notifications preview (Standard -> Next:, Detailed -> Next touch: + Last touch:), preserves scroll on toggles, and export downloads a backup.
      await page.locator('#btn-open-auth-gate').click();
      await page.waitForSelector('#auth-gate-dialog[open]');
      assert.equal(await page.locator('#btn-auth-safe-view').count(), 0, 'no Safe View in Settings');
      await page.locator('#crm-notif-panel [data-notif-detail="detailed"]').scrollIntoViewIfNeeded();
      assert.equal(await page.locator('#crm-notif-panel [data-notif-detail="standard"]:checked').count(), 1, 'Standard detail is default');
      const standardInitialPreview = await page.textContent('#notif-detail-preview');
      assert.match(standardInitialPreview, /Next:/, `Standard preview should show Next: (got: ${standardInitialPreview})`);
      assert.doesNotMatch(standardInitialPreview, /Last touch:/, 'Standard preview should not show Last touch:');
      const readSettingsScroll = () =>
        page.evaluate(() => {
          const d = document.getElementById('auth-gate-dialog');
          const c = document.getElementById('auth-gate-dialog-content');
          const b = c?.querySelector('.crm-dialog-body');
          return Math.max(d?.scrollTop || 0, c?.scrollTop || 0, b?.scrollTop || 0);
        });
      const beforeScroll = await readSettingsScroll();
      assert.ok(beforeScroll > 50, `expected Settings dialog to scroll down to Notifications (got ${beforeScroll}px)`);
      await page.locator('#crm-notif-panel label.crm-seg-opt', { has: page.locator('[data-notif-detail="detailed"]') }).click();
      await page.waitForSelector('#crm-notif-panel [data-notif-detail="detailed"]:checked');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const afterScroll = await readSettingsScroll();
      assert.ok(afterScroll > 50, `toggling notification detail must not jump scrollTop to 0 (before ${beforeScroll}px, after ${afterScroll}px)`);
      assert.ok(Math.abs(afterScroll - beforeScroll) < 40, `scrollTop shifted too much (before ${beforeScroll}px, after ${afterScroll}px)`);
      const detailedPreview = await page.textContent('#notif-detail-preview');
      assert.match(detailedPreview, /Next touch:/, `Detailed preview should show Next touch: (got: ${detailedPreview})`);
      assert.match(detailedPreview, /Last touch:/, `Detailed preview should show Last touch: (got: ${detailedPreview})`);
      await page.locator('#crm-notif-panel label.crm-seg-opt', { has: page.locator('[data-notif-detail="standard"]') }).click();
      await page.waitForSelector('#crm-notif-panel [data-notif-detail="standard"]:checked');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const afterStandardScroll = await readSettingsScroll();
      assert.ok(afterStandardScroll > 50, `toggling back to Standard must not jump scrollTop to 0 (before ${afterScroll}px, after ${afterStandardScroll}px)`);
      assert.ok(Math.abs(afterStandardScroll - afterScroll) < 40, `scrollTop shifted too much toggling back to Standard (before ${afterScroll}px, after ${afterStandardScroll}px)`);
      const standardBackPreview = await page.textContent('#notif-detail-preview');
      assert.match(standardBackPreview, /Next:/, `Standard preview should show Next: (got: ${standardBackPreview})`);
      assert.doesNotMatch(standardBackPreview, /Last touch:/, 'Standard preview should omit Last touch:');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-json')]);
      assert.match(download.suggestedFilename(), /^homeward-backup-\d{4}-\d{2}-\d{2}\.json$/);
      await context.close();
    });

    it('Bento Box: style switch persists, folder-tab views, mobile topbar & full layout pass with 0 overflow and 44px tap targets', async () => {
      const { page, context, errors } = await openCrm(vp);
      await setAppStyle(page, 'bento');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'bento');

      // Persists across reload.
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'bento', 'Bento persists on reload');
      assert.equal(await page.locator('#crm-filter-section').isHidden(), true, 'filter bar hidden on Bento Today');
      assert.equal(await page.locator('.crm-bn-grid').count(), 1, 'Bento summary grid renders');
      const bentoTodayCount = await page.locator('.crm-today-main .crm-bn-folder').count();
      assert.ok(bentoTodayCount >= 5, 'Bento folder cards render');
      assert.equal(Number(await page.textContent('.crm-bn-tile-navy .crm-bn-tile-num')), bentoTodayCount, 'navy tile count matches Today client cards');
      assert.ok(await page.locator('.crm-today-main .crm-bn-tab').count() >= 5, 'peeking folder tabs render');

      if (vp.mobile) {
        assert.equal(await page.locator('.crm-topbar .crm-bento-badge').isVisible(), true, 'Bento H badge visible');
        assert.equal(await page.locator('#btn-header-add-client').isVisible(), true, 'Bento + Client butter button visible');
        const brandBox = await page.locator('.crm-topbar .crm-brand-text-wrap').boundingBox();
        const firstActionBox = await page.locator('.crm-topbar-actions button:visible').first().boundingBox();
        assert.ok(brandBox.x + brandBox.width < firstActionBox.x, `Bento topbar brand (${brandBox.x + brandBox.width}) overlaps actions (${firstActionBox.x})`);
      }

      // Every screen in Bento Box: 0 overflow, 0 mojibake, >= 44px tap targets.
      for (const tab of ['today', 'pipeline', 'clients', 'showings', 'keydates', 'archived']) {
        await goTab(page, tab);
        await openFilters(page);
        await layoutChecks(page, `bento ${tab} @${vp.width}`, '#crm-view-root');
        const shellBad = await tapTargetProblems(page, vp.mobile ? '.crm-bottom-nav' : '.crm-sidebar');
        assert.deepEqual(shellBad, [], `bento ${tab} nav tap targets: ${shellBad.join('; ')}`);
        const topBad = await tapTargetProblems(page, '.crm-topbar');
        assert.deepEqual(topBad, [], `bento ${tab} topbar tap targets: ${topBad.join('; ')}`);
        if (tab === 'pipeline') {
          if (vp.mobile) {
            await page.locator('.crm-stage-tab[data-mobile-stage-tab="lead"]').click();
            assert.ok(await page.locator('.crm-mobile-pipeline-list .crm-bn-pipe-card').count() >= 1, 'mobile Bento pipeline card');
          } else {
            assert.ok(await page.locator('.crm-kanban .crm-kcard.is-bento').count() >= 1, 'desktop Bento Kanban card');
          }
        } else if (tab === 'clients') {
          assert.ok(await page.locator('.crm-bn-client-card').count() >= 4, 'Bento client cards');
        } else if (tab === 'showings') {
          assert.ok(await page.locator('.crm-bn-showing-card, .crm-bn-listing-card').count() >= 1, 'Bento showing/listing cards');
        } else if (tab === 'keydates') {
          assert.equal(await page.locator('.crm-bn-cal').count(), 1, 'Bento calendar');
        } else if (tab === 'archived') {
          assert.ok(await page.locator('.crm-bn-archive-card').count() >= 1, 'Bento archive card');
        }
      }

      // Client Profile + Settings in Bento Box.
      await goTab(page, 'clients');
      await openProfile(page, 'demo-client-mason-sterling');
      assert.equal(await page.locator('#client-profile-dialog .crm-bn-profile-head').count(), 1, 'Bento profile header');
      assert.equal(await page.locator('#client-profile-dialog #profile-section-select').count(), 1, 'Bento profile uses section dropdown');
      assert.equal(await page.locator('#followup-panel[open], #photo-panel[open]').count(), 0, 'Bento disclosures start collapsed');
      await layoutChecks(page, 'bento profile overview collapsed', '#client-profile-dialog');
      await expandDisclosure(page, '#followup-panel');
      assert.equal(await page.locator('#fu-repeat-panel[open]').count(), 0, 'Bento repeating schedule starts collapsed');
      await expandDisclosure(page, '#fu-repeat-panel');
      await expandDisclosure(page, '#photo-panel');
      await layoutChecks(page, 'bento profile overview expanded', '#client-profile-dialog');
      for (const ptab of ['notes', 'logs', 'showings', 'liked', 'keydates']) {
        await selectProfileTab(page, ptab);
        await layoutChecks(page, `bento profile ${ptab}`, '#client-profile-dialog');
      }
      await page.click('#client-profile-dialog [data-close-dialog="client-profile-dialog"]');
      await page.locator('#btn-open-auth-gate').click();
      await page.waitForSelector('#auth-gate-dialog[open]');
      await layoutChecks(page, 'bento settings', '#auth-gate-dialog');
      await page.click('#auth-gate-dialog [data-close-dialog="auth-gate-dialog"]');

      // Switch cleanly from Bento -> Classic -> Pocket Planner.
      await setAppStyle(page, 'classic');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'classic');
      await setAppStyle(page, 'pocket');
      assert.equal(await page.evaluate(() => document.body.getAttribute('data-style')), 'pocket');
      await goTab(page, 'today');
      assert.equal(await page.locator('.crm-pk-spotlight').count(), 1, 'Pocket Planner restored cleanly');

      assert.deepEqual(errors, []);
      await context.close();
    });

    /* ---------- feedback round: calendar, stepper, purchased home, thumbnails ---------- */

    it('Key dates calendar: month nav, chips on days, chip opens the client, agenda, add/edit/remove, yearly repeat', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'keydates');
      await page.waitForSelector('.crm-cal-grid');
      const monthName = (d) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const now = new Date();
      const title = () => page.textContent('#crm-cal-title');
      assert.equal(await title(), monthName(now));
      assert.equal(await page.locator('.crm-cal-weekdays span').count(), 7);

      // prev / next / today
      await page.click('[data-cal-nav="next"]');
      assert.equal(await title(), monthName(new Date(now.getFullYear(), now.getMonth() + 1, 1)));
      await page.click('[data-cal-nav="prev"]');
      await page.click('[data-cal-nav="prev"]');
      assert.equal(await title(), monthName(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
      await page.click('[data-cal-nav="today"]');
      assert.equal(await title(), monthName(now));
      assert.equal(await page.locator('.crm-cal-cell.is-today').count(), 1);

      // Cells are big enough to tap, on every screen size.
      const cellBox = await page.locator('.crm-cal-cell.is-today .crm-cal-day').boundingBox();
      assert.ok(Math.min(cellBox.width, cellBox.height) >= 43.5, `day cell ${Math.round(cellBox.width)}x${Math.round(cellBox.height)}`);

      // Add a yearly date on a day of this month from the calendar.
      const dayStr = await page.getAttribute('.crm-cal-cell.is-today', 'data-cal-day');
      await page.locator('.crm-cal [data-open-new-keydate]').first().click();
      await page.waitForSelector('#keydate-form-dialog[open]');
      assert.equal(await page.inputValue('#kf-date'), dayStr, 'form starts on the selected day');
      await page.selectOption('#kf-client-id', 'demo-client-mason-sterling');
      await page.fill('#kf-label', 'Pool party');
      await page.locator('#keydate-form-dialog button[type="submit"]').click();
      await page.waitForFunction(() => !document.querySelector('#keydate-form-dialog[open]'));
      const cell = page.locator(`.crm-cal-cell[data-cal-day="${dayStr}"]`);
      assert.equal(await cell.locator('.crm-cal-chip').count(), 1, 'chip on the day');
      await shot(page, 'keydates', vp);
      await layoutChecks(page, 'calendar', '#crm-view-root');

      // Agenda for the selected day lists it with Contact / Edit / Remove.
      const row = page.locator('#crm-cal-agenda .crm-agenda-row', { hasText: 'Pool party' });
      assert.equal(await row.count(), 1);
      assert.equal(await row.locator('[data-open-contact]').count(), 1);

      // Edit it.
      await row.locator('[data-edit-keydate]').click();
      await page.waitForSelector('#keydate-form-dialog[open]');
      assert.equal(await page.inputValue('#kf-label'), 'Pool party');
      await page.fill('#kf-label', 'Pool party 2');
      await page.locator('#keydate-form-dialog button[type="submit"]').click();
      await page.waitForFunction(() => !document.querySelector('#keydate-form-dialog[open]'));
      assert.equal(await page.locator('#crm-cal-agenda .crm-agenda-row', { hasText: 'Pool party 2' }).count(), 1);
      assert.equal((await readState(page)).key_dates.filter((k) => k.label.startsWith('Pool party')).length, 1, 'edit does not duplicate');

      // It repeats every year: same day, 12 months on.
      for (let i = 0; i < 12; i += 1) await page.click('[data-cal-nav="next"]');
      const nextYear = `${Number(dayStr.slice(0, 4)) + 1}${dayStr.slice(4)}`;
      assert.equal(await page.locator(`.crm-cal-cell[data-cal-day="${nextYear}"] .crm-cal-chip`).count(), 1, 'recurring date shows next year');
      await page.click('[data-cal-nav="today"]');

      // Open the client: chip (desktop) or day + agenda name (phone).
      if (vp.mobile) {
        await page.locator(`.crm-cal-cell[data-cal-day="${dayStr}"] .crm-cal-day`).click({ position: { x: 14, y: 14 } });
        await page.locator('#crm-cal-agenda .crm-agenda-row', { hasText: 'Pool party 2' }).locator('[data-open-profile]').click();
      } else {
        await page.locator(`.crm-cal-cell[data-cal-day="${dayStr}"] .crm-cal-chip`).click();
      }
      await page.waitForSelector('#client-profile-dialog[open]');
      assert.match(await page.textContent('#profile-dialog-title'), /Mason & Chloe Sterling/);
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();

      // Selecting another day swaps the agenda.
      const other = await page.locator('.crm-cal-cell.has-events:not(.is-selected) .crm-cal-day').count();
      if (other) {
        await page.locator('.crm-cal-cell.has-events:not(.is-selected) .crm-cal-day').first().click({ position: { x: 14, y: 14 } });
        assert.equal(await page.locator('#crm-cal-agenda .crm-agenda-row').count() >= 1, true);
      }

      // Remove it.
      await page.locator(`.crm-cal-cell[data-cal-day="${dayStr}"] .crm-cal-day`).click({ position: { x: 14, y: 14 } });
      await page.locator('#crm-cal-agenda .crm-agenda-row', { hasText: 'Pool party 2' }).locator('[data-delete-keydate]').click();
      await page.waitForFunction(() => !/Pool party 2/.test(document.getElementById('crm-view-root').textContent));
      assert.equal(await page.locator(`.crm-cal-cell[data-cal-day="${dayStr}"] .crm-cal-chip`).count(), 0);
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Clients stage: no stepper buttons; themed stage menu (not the OS list) with colors, check, keys, confirm and cancel, Closed asks for the home', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'clients');
      const id = 'demo-client-mason-sterling';
      const card = () => page.locator(`[data-client-card-id="${id}"]`).first();
      const stage = async () => (await clientById(page, id)).stage;
      const start = await stage();
      const keys = ['lead', 'touring', 'offer', 'under_contract', 'closed'];
      const labels = { lead: 'Lead', touring: 'Touring', offer: 'Offer', under_contract: 'Under Contract', closed: 'Closed' };

      assert.equal(await page.locator('.crm-stepper, [data-change-stage-client], .crm-step-btn').count(), 0, 'stepper is gone');
      const trigger = card().locator('.crm-ms-trigger').first();
      assert.equal((await trigger.textContent()).trim(), labels[start]);
      assert.equal(await trigger.getAttribute('aria-haspopup'), 'listbox');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.ok((await trigger.boundingBox()).height >= 43.5, 'pill is a 44px tap target');
      assert.deepEqual(await nativeSelectsLeft(page), [], 'every select is themed');

      await trigger.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      // Open: rounded warm popover under the pill, five stages with colored dots, check on the current one.
      await trigger.click();
      const menu = page.locator('.crm-ms-menu');
      await menu.waitFor();
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      assert.equal(await menu.getAttribute('role'), 'listbox');
      assert.equal(await menu.locator('[role=option]').count(), 5);
      assert.equal(await menu.locator('.crm-ms-dot').count(), 5);
      const cur = menu.locator('[role=option][aria-selected=true]');
      assert.equal(await cur.count(), 1);
      assert.equal((await cur.locator('.crm-ms-opt-text').textContent()).trim(), labels[start]);
      assert.equal((await cur.locator('.crm-ms-check').textContent()).trim(), '\u2713');
      const css = await menu.evaluate((el) => { const c = getComputedStyle(el); return { radius: parseFloat(c.borderTopLeftRadius), shadow: c.boxShadow, font: getComputedStyle(el.querySelector('.crm-ms-opt')).fontFamily }; });
      assert.ok(css.radius >= 14, `menu radius ${css.radius}`);
      assert.notEqual(css.shadow, 'none');
      assert.match(css.font, /Inter/);
      if (vp.mobile) {
        assert.ok(await menu.evaluate((el) => el.classList.contains('is-sheet')), 'phones get a bottom sheet');
      } else {
        await page.waitForTimeout(250);
        const tb = await trigger.boundingBox();
        const mb = await menu.boundingBox();
        assert.ok(Math.abs(mb.x - tb.x) < 4 && mb.y >= tb.y + tb.height - 2 && mb.y < tb.y + tb.height + 14, 'anchored under the pill');
      }
      await page.waitForTimeout(250);
      await shot(page, 'stage-menu', vp);
      for (const o of await menu.locator('[role=option]').all()) assert.ok((await o.boundingBox()).height >= 43.5);

      // Keyboard: arrows move, Esc closes without changing anything and returns focus to the pill.
      await page.keyboard.press('ArrowDown');
      assert.equal(await menu.getAttribute('aria-activedescendant') !== null, true);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
      assert.equal(await trigger.evaluate((el) => document.activeElement === el), true, 'focus returns to the pill');
      assert.equal(await stage(), start);
      // Click outside closes.
      await trigger.click();
      await menu.waitFor();
      await page.mouse.click(3, 3);
      await menu.waitFor({ state: 'detached' });
      // Tab stays inside the open menu.
      await trigger.click();
      await menu.waitFor();
      await page.keyboard.press('Tab');
      assert.equal(await menu.evaluate((el) => el === document.activeElement), true, 'focus trapped in the menu');
      await page.keyboard.press('Escape');

      // Pick with the keyboard: Cancel keeps the stage and the pill.
      const target = keys[keys.indexOf(start) + 1] || keys[0];
      await trigger.focus();
      await page.keyboard.press('ArrowDown');
      await menu.waitFor();
      await page.locator('.crm-ms-menu [role=option]', { hasText: new RegExp(`^\\s*${labels[target]}`) }).first().click();
      await page.waitForSelector('#crm-confirm-dialog[open]');
      assert.equal((await page.textContent('#crm-confirm-dialog-title')).trim(), `Move Mason & Chloe Sterling to ${labels[target]}?`);
      await page.locator('#crm-confirm-dialog [data-close-dialog="crm-confirm-dialog"]').last().click();
      await page.waitForFunction(() => !document.querySelector('#crm-confirm-dialog[open]'));
      assert.equal(await stage(), start, 'cancel does not move');
      assert.equal((await card().locator('.crm-ms-trigger').first().textContent()).trim(), labels[start], 'pill snaps back on cancel');

      // Move works; walk to Closed, which asks for the home.
      await chooseStage(page, id, labels[target]);
      await page.waitForFunction(([k, cid, to]) => JSON.parse(localStorage.getItem(k)).clients.find((c) => c.id === cid).stage === to, [STORE_KEY, id, target]);
      await closeToast(page);
      assert.equal((await card().locator('.crm-ms-trigger').first().textContent()).trim(), labels[target]);
      if (target !== 'closed') {
        await chooseStage(page, id, 'Closed');
        await page.waitForSelector('#purchased-dialog[open]');
        assert.equal(await stage(), 'closed');
        await page.locator('#purchased-dialog [data-close-dialog="purchased-dialog"]').last().click();
      }

      // Dialog selects are themed too.
      await page.locator('[data-open-client-modal]').first().click();
      await page.waitForSelector('#client-form-dialog[open]');
      assert.deepEqual(await nativeSelectsLeft(page), []);
      await page.locator('#client-form-dialog .crm-ms-trigger').first().click();
      assert.equal(await page.locator('#client-form-dialog .crm-ms-menu[role=listbox]').count(), 1, 'menu opens inside the dialog');
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#client-form-dialog[open]').count(), 1, 'Esc closes the menu, not the dialog');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Today reason line: every Overdue / Due today card says what it is for, with age', async () => {
      const { page, context, errors } = await openCrm(vp);
      const cards = page.locator('#crm-sec-overdue [data-client-card-id], #crm-sec-due [data-client-card-id]');
      const n = await cards.count();
      assert.ok(n >= 3, 'fixture has overdue / due cards');
      for (let i = 0; i < n; i += 1) {
        const chip = cards.nth(i).locator('.crm-reason').first();
        assert.equal(await chip.count(), 1, `card ${i} has a reason chip`);
        assert.equal(await chip.isVisible(), true, `card ${i} reason pill is visible`);
        assert.match((await chip.locator('.crm-reason-text').textContent()).trim(), /\S+ \u00B7 \S+|:\s*\S+/, 'label with age');
      }
      const sarah = page.locator('#crm-sec-overdue [data-client-card-id="demo-client-sarah-jenkins"] .crm-reason').first();
      assert.match((await sarah.locator('.crm-reason-text').textContent()).trim(), /^Follow-up \u00B7 \d+d late$/);
      assert.equal(await page.locator('.crm-today-main').evaluate((el) => /Overdue by/.test(el.innerText)), false, 'no vague "Overdue by" text on Today');
      assert.equal(await page.locator('#crm-sec-new .crm-reason').first().locator('.crm-reason-text').textContent().then((t) => /^New (lead not contacted|inquiry) \u00B7 \d+d$|^New lead not contacted \u00B7 today$/.test(t.trim()) || t.trim()), true);
      await shot(page, 'today-reasons', vp);
      await layoutChecks(page, 'today reasons', '.crm-today-main');
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Custom follow-up: edit what a reminder is for and when (per reminder and per client); overdue line uses it; logging contact clears the one-off', async () => {
      const { page, context, errors } = await openCrm(vp);
      const id = 'demo-client-sarah-jenkins';
      const origInterval = (await clientById(page, id)).check_in_interval_days;
      await openProfile(page, id);
      const panel = page.locator('#followup-panel');
      assert.equal(await panel.count(), 1);
      assert.equal(await panel.getAttribute('open'), null, 'follow-up disclosure starts collapsed');
      await expandDisclosure(page, '#followup-panel');
      assert.match(await panel.textContent(), /Next check-in/);
      assert.match(await panel.textContent(), /Repeating schedule \(optional\)/);
      assert.equal(await page.locator('#fu-repeat-panel').getAttribute('open'), null, 'repeating schedule starts collapsed');
      await shot(page, 'followup-panel', vp);
      await layoutChecks(page, 'follow-up panel', '#followup-panel');

      // Schedule a one-time follow-up date + note WITHOUT opening #fu-repeat-panel or touching #profile-interval-input.
      const futureDay = chicagoDay(5);
      const [fy, fm, fd] = futureDay.split('-').map(Number);
      const futureShort = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(
        new Date(Date.UTC(fy, fm - 1, fd, 12, 0, 0)),
      );
      await page.fill('#fu-next-label', 'Call about appraisal');
      await page.fill('#fu-next-date', futureDay);
      await page.locator('#followup-panel [data-save-interval]').first().click();
      await page.waitForFunction(() => /Saved/.test(document.getElementById('crm-toast').textContent));
      let c = await clientById(page, id);
      assert.equal(c.next_followup_label, 'Call about appraisal');
      assert.equal(c.next_followup_on, futureDay);
      assert.equal(c.check_in_interval_days, origInterval, 'one-time save keeps existing interval');
      assert.equal(c._clear_cols, undefined, 'markers never stay on the saved client');
      assert.equal(await page.locator('#fu-repeat-panel').getAttribute('open'), null, 'repeating schedule stays collapsed');
      await page.locator('#followup-panel > summary').click();
      await page.waitForFunction(() => !document.querySelector('#followup-panel')?.open);
      const collapsedSummary = (await page.locator('#followup-panel .crm-disclosure-sub').textContent()).trim();
      assert.ok(
        collapsedSummary.includes(futureShort) && collapsedSummary.includes('Call about appraisal'),
        `collapsed summary should surface scheduled date (${futureShort}) and note, got: ${collapsedSummary}`,
      );
      await closeToast(page);

      // Expand repeating schedule to customize both the next reminder and the repeating cadence/default label.
      await expandDisclosure(page, '#followup-panel');
      await expandDisclosure(page, '#fu-repeat-panel');
      await layoutChecks(page, 'follow-up repeat panel', '#followup-panel');
      await page.fill('#fu-next-label', 'Send closing gift');
      await page.fill('#fu-next-date', chicagoDay(-2));
      await page.fill('#fu-default-label', 'Monthly check-in');
      await page.fill('#profile-interval-input', '30');
      await page.locator('#fu-repeat-panel [data-save-interval]').click();
      await page.waitForFunction(() => /Saved/.test(document.getElementById('crm-toast').textContent));
      c = await clientById(page, id);
      assert.equal(c.next_followup_label, 'Send closing gift');
      assert.equal(c.next_followup_on, chicagoDay(-2));
      assert.equal(c.followup_label, 'Monthly check-in');
      assert.equal(c.check_in_interval_days, 30);
      assert.equal(c._clear_cols, undefined, 'markers never stay on the saved client');
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();
      await page.waitForFunction(() => !document.querySelector('#client-profile-dialog[open]'));
      let chip = page.locator('#crm-sec-overdue [data-client-card-id="demo-client-sarah-jenkins"] .crm-reason-text').first();
      assert.equal((await chip.textContent()).trim(), 'Send closing gift \u00B7 2d late');

      // Clear the one-off: the client default label takes over.
      await openProfile(page, id);
      await expandDisclosure(page, '#followup-panel');
      await expandDisclosure(page, '#fu-repeat-panel');
      await page.fill('#fu-next-label', '');
      await page.fill('#fu-next-date', '');
      await page.fill('#profile-interval-input', '7');
      await page.locator('#fu-repeat-panel [data-save-interval]').click();
      await page.waitForFunction((cid) => { const c = JSON.parse(localStorage.getItem('amberly_crm_v1')).clients.find((x) => x.id === cid); return !c.next_followup_on && !c.next_followup_label; }, id);
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();
      await page.waitForFunction(() => !document.querySelector('#client-profile-dialog[open]'));
      const text = (await page.locator('[data-client-card-id="demo-client-sarah-jenkins"] .crm-reason-text').first().textContent()).trim();
      assert.match(text, /^Monthly check-in \u00B7 (\d+d late|due today)$/);

      // Set a one-off again (without opening repeating schedule), then log a call: the reminder is done.
      await openProfile(page, id);
      await expandDisclosure(page, '#followup-panel');
      await page.fill('#fu-next-label', 'Send closing gift');
      await page.fill('#fu-next-date', chicagoDay(-1));
      await page.locator('#followup-panel [data-save-interval]').first().click();
      await page.waitForFunction((cid) => JSON.parse(localStorage.getItem('amberly_crm_v1')).clients.find((x) => x.id === cid).next_followup_label === 'Send closing gift', id);
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();
      await page.waitForFunction(() => !document.querySelector('#client-profile-dialog[open]'));
      await page.locator(`[data-client-card-id="${id}"] [data-open-contact]`).first().click();
      await page.waitForSelector('#crm-contact-dialog[open]');
      await page.locator('#crm-contact-dialog [data-contact-row="call"]').click();
      await page.waitForFunction((cid) => !JSON.parse(localStorage.getItem('amberly_crm_v1')).clients.find((x) => x.id === cid).next_followup_label, id);
      c = await clientById(page, id);
      assert.equal(c.next_followup_on, null);
      assert.equal(c.followup_label, 'Monthly check-in', 'client default stays');
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Client photo (local mode): pick, crop to a 256px circle webp, shows on Today / Clients / profile, remove falls back to initials', async () => {
      const { page, context, errors } = await openCrm(vp);
      const id = 'demo-client-sarah-jenkins';
      const png = await page.evaluate(() => {
        const cv = document.createElement('canvas');
        cv.width = 600; cv.height = 400;
        const x = cv.getContext('2d');
        x.fillStyle = '#c8683f'; x.fillRect(0, 0, 600, 400);
        x.fillStyle = '#16302f'; x.beginPath(); x.arc(300, 200, 120, 0, 7); x.fill();
        return cv.toDataURL('image/png').split(',')[1];
      });
      await openProfile(page, id);
      assert.equal(await page.locator('#photo-panel').count(), 1, 'local mode always offers photos');
      assert.equal(await page.locator('#photo-panel').getAttribute('open'), null, 'photo disclosure starts collapsed');
      await expandDisclosure(page, '#photo-panel');
      assert.equal(await page.locator('#photo-panel [data-remove-avatar]').count(), 0, 'nothing to remove yet');
      await page.setInputFiles('#avatar-file-input', { name: 'pic.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await page.waitForSelector('#avatar-crop-dialog[open]');
      await layoutChecks(page, 'crop dialog', '#avatar-crop-dialog');
      await shot(page, 'photo-crop', vp);
      await page.fill('#avatar-zoom', '1.6');
      await page.locator('#avatar-crop-canvas').dispatchEvent('pointerdown', { clientX: 100, clientY: 100, pointerId: 1 });
      await page.click('#btn-save-avatar');
      await page.waitForFunction(() => !document.querySelector('#avatar-crop-dialog[open]'));
      const c = await clientById(page, id);
      assert.match(c.avatar_data_url, /^data:image\/webp;base64,/);
      const dims = await page.evaluate((u) => new Promise((r) => { const i = new Image(); i.onload = () => { const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height; const g = cv.getContext('2d'); g.drawImage(i, 0, 0); r({ w: i.width, h: i.height, corner: g.getImageData(1, 1, 1, 1).data[3], mid: g.getImageData(128, 128, 1, 1).data[3] }); }; i.src = u; }), c.avatar_data_url);
      assert.deepEqual([dims.w, dims.h], [256, 256]);
      assert.equal(dims.corner, 0, 'corners are transparent (circle)');
      assert.equal(dims.mid, 255);
      assert.ok(c.avatar_data_url.length < 60000, 'small file');
      assert.equal(await page.locator('#client-profile-dialog .crm-avatar-img').count() >= 1, true, 'profile shows the photo');
      assert.equal(await page.locator('#photo-panel [data-remove-avatar]').count(), 1);
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();
      await page.waitForFunction(() => !document.querySelector('#client-profile-dialog[open]'));
      assert.equal(await page.locator(`.crm-today-main [data-client-card-id="${id}"] .crm-avatar-img`).count(), 1, 'Today card');
      await goTab(page, 'clients');
      assert.equal(await page.locator(`[data-client-card-id="${id}"] .crm-avatar-img`).count(), 1, 'Clients card');
      await goTab(page, 'pipeline');
      if (await page.locator(`[data-kanban-client-id="${id}"]`).count()) {
        assert.equal(await page.locator(`[data-kanban-client-id="${id}"] .crm-avatar-img`).count(), 1, 'pipeline card');
      }
      // Remove: back to initials.
      await goTab(page, 'clients');
      await openProfile(page, id);
      await expandDisclosure(page, '#photo-panel');
      await page.click('[data-remove-avatar]');
      await page.waitForFunction((cid) => !JSON.parse(localStorage.getItem('amberly_crm_v1')).clients.find((x) => x.id === cid).avatar_data_url, id);
      assert.equal(await page.locator('#client-profile-dialog .crm-avatar-img').count(), 0);
      assert.match(await page.locator('#client-profile-dialog .crm-avatar').first().textContent(), /SJ/);
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Clients cards: collapsed to photo, name, stage pill and actions; tap expands inline (aria-expanded, one at a time on phones)', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'clients');
      const cards = page.locator('[data-client-card-id][data-collapsible]');
      const n = await cards.count();
      assert.ok(n >= 4);
      const first = cards.nth(0);
      const second = cards.nth(1);
      const toggle = (card) => card.locator('[data-toggle-card]');
      assert.equal(await toggle(first).getAttribute('aria-expanded'), 'false');
      // Collapsed: avatar, name, stage pill, Contact / Note / Log / More. Nothing else visible.
      for (const sel of ['.crm-avatar', '.crm-name-btn', '.crm-ms-trigger', '[data-open-contact]', '[data-profile-tab="notes"]', '[data-profile-tab="logs"]', '[data-open-more]']) {
        assert.ok(await first.locator(sel).first().isVisible(), `${sel} visible when collapsed`);
      }
      assert.equal(await first.locator('.crm-card-more').evaluate((el) => el.getBoundingClientRect().height), 0, 'details take no room');
      assert.equal(await first.locator('.crm-card-more').evaluate((el) => el.hasAttribute('inert')), true);
      assert.equal(await first.locator('.crm-card-more').evaluate((el) => getComputedStyle(el).transitionProperty.includes('grid-template-rows')), true, 'animated');
      const collapsedH = (await first.boundingBox()).height;
      await shot(page, 'clients-collapsed', vp);
      await layoutChecks(page, 'clients collapsed', '#crm-view-root');

      // Buttons do not toggle.
      await first.locator('[data-open-contact]').click();
      await page.waitForSelector('#crm-contact-dialog[open]');
      await page.locator('#crm-contact-dialog [data-close-dialog="crm-contact-dialog"]').last().click();
      await page.waitForFunction(() => !document.querySelector('#crm-contact-dialog[open]'));
      assert.equal(await toggle(first).getAttribute('aria-expanded'), 'false');

      // Tap the card body (not a button): opens.
      await first.click({ position: { x: 12, y: 12 } });
      assert.equal(await toggle(first).getAttribute('aria-expanded'), 'true');
      await page.waitForTimeout(400);
      assert.ok((await first.boundingBox()).height > collapsedH + 30, 'expanded inline');
      assert.equal(await first.locator('.crm-card-more').evaluate((el) => el.hasAttribute('inert')), false);
      assert.ok(await first.locator('.crm-card-more [data-open-profile]').first().isVisible(), 'Open profile inside the details');
      assert.match(await toggle(first).getAttribute('aria-label'), /^Hide details for /);
      await shot(page, 'clients-expanded', vp);
      await layoutChecks(page, 'clients expanded', '#crm-view-root');
      // Chevron button toggles too.
      await toggle(first).click();
      assert.equal(await toggle(first).getAttribute('aria-expanded'), 'false');
      await first.click({ position: { x: 12, y: 12 } });

      // Second card: on phones the first closes; on desktop both stay open.
      await second.click({ position: { x: 12, y: 12 } });
      assert.equal(await toggle(second).getAttribute('aria-expanded'), 'true');
      assert.equal(await toggle(first).getAttribute('aria-expanded'), vp.mobile ? 'false' : 'true');
      assert.equal(await page.locator('[data-collapsible].is-expanded').count(), vp.mobile ? 1 : 2);
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Clients sort: six options, remembered in localStorage, works with search and filters', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'clients');
      const opts = await page.$$eval('#crm-sort option', (os) => os.map((o) => o.textContent.trim()));
      for (const want of ['Name A-Z', 'Last contacted (oldest first)', 'Recently added', 'Stage', 'Next follow-up', 'Key date soon']) assert.ok(opts.includes(want), want);
      const names = () => page.$$eval('[data-client-card-id] .crm-name-btn', (els) => els.map((e) => e.textContent.trim()));
      const sortBy = async (key) => { await page.selectOption('#crm-sort', key); await page.waitForFunction((k) => document.querySelector('#crm-sort').value === k, key); };
      const st = await readState(page);
      const active = st.clients.filter((c) => c.stage !== 'lost_archived');
      const nameOf = (c) => c.full_name;

      await sortBy('name');
      assert.deepEqual(await names(), active.map(nameOf).sort((a, b) => a.localeCompare(b)));
      await sortBy('last_contacted');
      const lc = active.map((c) => ({ n: c.full_name, t: c.last_contacted_at ? Date.parse(c.last_contacted_at) : -Infinity }));
      const gotLc = await names();
      const tOf = (n) => lc.find((x) => x.n === n).t;
      for (let i = 1; i < gotLc.length; i += 1) assert.ok(tOf(gotLc[i - 1]) <= tOf(gotLc[i]), 'oldest contact first, never-contacted at the top');
      await sortBy('recent');
      const gotRecent = await names();
      const cOf = (n) => active.find((c) => c.full_name === n).created_at || '';
      for (let i = 1; i < gotRecent.length; i += 1) assert.ok(cOf(gotRecent[i - 1]) >= cOf(gotRecent[i]), 'newest first');
      await sortBy('stage');
      const order = ['lead', 'touring', 'offer', 'under_contract', 'closed', 'seller_lead', 'listing_appt', 'listing_prep', 'seller_active', 'seller_under_contract', 'seller_closed'];
      const gotStage = await names();
      const sOf = (n) => order.indexOf(active.find((c) => c.full_name === n).stage);
      for (let i = 1; i < gotStage.length; i += 1) assert.ok(sOf(gotStage[i - 1]) <= sOf(gotStage[i]), 'pipeline order');
      await sortBy('followup');
      await sortBy('keydate');

      // Remembered across a reload.
      assert.equal(await page.evaluate(() => localStorage.getItem('amberly_crm_sort_v1')), 'keydate');
      await sortBy('name');
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      await goTab(page, 'clients');
      assert.equal(await page.inputValue('#crm-sort'), 'name');

      // With search: sort still applies to the filtered list.
      await page.fill('#crm-search-input', 'hannah');
      await page.waitForFunction(() => document.querySelectorAll('[data-client-card-id]').length > 0);
      const filtered = await names();
      assert.ok(filtered.length < active.length && filtered.length >= 2);
      assert.deepEqual(filtered, [...filtered].sort((a, b) => a.localeCompare(b)));
      await sortBy('stage');
      const filtered2 = await names();
      assert.deepEqual([...filtered2].sort(), [...filtered].sort(), 'same clients, new order');
      for (let i = 1; i < filtered2.length; i += 1) assert.ok(sOf(filtered2[i - 1]) <= sOf(filtered2[i]));
      assert.equal(await page.inputValue('#crm-search-input'), 'hannah');
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Purchased home: asked on Closed, pick or type, link, shows on profile and Closed card, edit, remove, skip', async () => {
      const { page, context, errors } = await openCrm(vp);
      await page.route('**/.netlify/functions/listing-preview*', (route) =>
        route.fulfill({ contentType: 'application/json', body: JSON.stringify({ image: 'https://thumbs.test/bought.svg' }) }),
      );
      await page.route('https://thumbs.test/**', (route) =>
        route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#0f5e5c"/></svg>' }),
      );
      await goTab(page, 'clients');
      const id = 'demo-client-mason-sterling';
      await chooseStage(page, id, 'Closed');
      await page.waitForSelector('#purchased-dialog[open]');
      await shot(page, 'purchased-prompt', vp);
      await layoutChecks(page, 'purchased dialog', '#purchased-dialog');
      assert.ok((await page.inputValue('#pf-date')).length === 10, 'closing date defaults to today');

      // Required address.
      await page.click('#btn-save-purchased');
      assert.equal(await page.locator('#purchased-dialog[open]').count(), 1);

      await page.fill('#pf-address', '77 Prairie View Dr, Aledo, TX');
      await page.fill('#pf-price', '412000');
      await page.fill('#pf-link', 'https://example.com/homes/77-prairie');
      await page.click('#btn-save-purchased');
      await page.waitForFunction(() => !document.querySelector('#purchased-dialog[open]'));
      let client = await clientById(page, id);
      assert.equal(client.purchased_address, '77 Prairie View Dr, Aledo, TX');
      assert.equal(client.purchased_price, 412000);
      assert.equal(client.purchased_listing_url, 'https://example.com/homes/77-prairie');
      await page.waitForFunction(([k, cid]) => JSON.parse(localStorage.getItem(k)).clients.find((c) => c.id === cid).purchased_thumbnail_url, [STORE_KEY, id]);
      assert.equal((await clientById(page, id)).purchased_thumbnail_url, 'https://thumbs.test/bought.svg');

      // Closed pipeline card shows it, linked.
      await goTab(page, 'pipeline');
      if (vp.mobile) await page.locator('.crm-stage-tab[data-mobile-stage-tab="closed"]').click();
      const kcard = page.locator(`.crm-kcard[data-client-card-id="${id}"]`);
      const kLink = kcard.locator('a[data-purchased-link]');
      assert.equal(await kLink.textContent(), '77 Prairie View Dr, Aledo, TX');
      assert.equal(await kLink.getAttribute('href'), 'https://example.com/homes/77-prairie');

      // Profile header and overview.
      await openProfile(page, id);
      assert.match(await page.textContent('#client-profile-dialog .crm-bought-line'), /Bought 77 Prairie View Dr/);
      assert.equal(await page.locator('#purchased-panel img.crm-thumb:not(.is-placeholder)').count(), 1, 'thumbnail on the panel');
      assert.match(await page.textContent('#purchased-panel'), /\$412,000/);
      await shot(page, 'profile-purchased', vp);
      await layoutChecks(page, 'profile purchased', '#client-profile-dialog');

      // Edit: pick one of her listings instead.
      await page.click('#purchased-panel [data-open-purchased]');
      await page.waitForSelector('#purchased-dialog[open]');
      const listingVal = await page.$eval('#pf-pick optgroup[label="My listings"] option', (o) => o.value);
      await page.selectOption('#pf-pick', listingVal);
      const picked = await page.inputValue('#pf-address');
      assert.ok(picked.length > 5);
      assert.equal(await page.inputValue('#pf-link'), '', 'her listings link to her site, not a pasted URL');
      assert.ok(/^(https:\/\/|\/)/.test(await page.inputValue('#pf-photo')), 'her listing photo is used directly');
      await page.click('#btn-save-purchased');
      await page.waitForFunction(() => !document.querySelector('#purchased-dialog[open]'));
      client = await clientById(page, id);
      assert.ok(client.purchased_listing_slug, 'listing slug saved');
      assert.match(await page.getAttribute('#client-profile-dialog .crm-bought-line a', 'href'), /^\/listings\/[^/]+\/$/);

      // Remove it.
      await page.click('#purchased-panel [data-open-purchased]');
      await page.click('#purchased-dialog [data-remove-purchased]');
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction(([k, cid]) => !JSON.parse(localStorage.getItem(k)).clients.find((c) => c.id === cid).purchased_address, [STORE_KEY, id]);
      assert.equal(await page.locator('#client-profile-dialog .crm-bought-line').count(), 0);
      assert.equal(await page.locator('#client-profile-dialog [data-open-purchased]').count(), 1, 'Add home button on a Closed client');

      // Persists after reload (set once more first).
      await page.click('#client-profile-dialog [data-open-purchased]');
      await page.fill('#pf-address', '5 Keep Rd, Weatherford, TX');
      await page.click('#btn-save-purchased');
      await page.waitForFunction(() => !document.querySelector('#purchased-dialog[open]'));
      await page.reload();
      await page.waitForSelector('#crm-view-root > *');
      assert.equal((await clientById(page, id)).purchased_address, '5 Keep Rd, Weatherford, TX');
      assert.deepEqual(errors.filter((e) => !/thumbs\.test|ERR_/i.test(e)), []);
      await context.close();
    });

    it('Thumbnails: link preview, failure placeholder, manual photo, her listing photo, tours', async () => {
      const { page, context } = await openCrm(vp);
      const calls = [];
      await page.route('**/.netlify/functions/listing-preview*', (route) => {
        const target = new URL(route.request().url()).searchParams.get('url');
        calls.push(target);
        if (/broken/.test(target)) return route.fulfill({ status: 502, contentType: 'application/json', body: '{"image":null}' });
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ image: 'https://thumbs.test/found.svg' }) });
      });
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="#b04a28"/></svg>';
      await page.route('https://thumbs.test/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: svg }));
      await goTab(page, 'clients');
      const id = 'demo-client-garrett-boone';
      await openProfile(page, id, 'liked');
      const addLiked = async (fields) => {
        const before = await page.locator('#client-profile-dialog .crm-liked').count();
        await page.click('#client-profile-dialog [data-open-liked]');
        await page.waitForSelector('#liked-form-dialog[open]');
        for (const [sel, val] of Object.entries(fields)) await page.fill(sel, val);
        await page.click('#btn-save-liked');
        await page.waitForFunction((n) => document.querySelectorAll('#client-profile-dialog .crm-liked').length === n, before + 1);
      };
      const likedState = async (needle) => (await readState(page)).liked_houses.find((h) => h.address.includes(needle));

      // 1. Outside link: preview fetched and saved.
      await addLiked({ '#lf-address': '9 Found St, Aledo, TX', '#lf-link': 'https://outside.example.com/home/9' });
      await page.waitForFunction(([k]) => JSON.parse(localStorage.getItem(k)).liked_houses.some((h) => h.address.includes('9 Found St') && h.thumbnail_url), [STORE_KEY]);
      assert.equal((await likedState('9 Found St')).thumbnail_url, 'https://thumbs.test/found.svg');
      assert.ok(calls.some((u) => u.includes('outside.example.com/home/9')));
      const found = page.locator('#client-profile-dialog .crm-liked', { hasText: '9 Found St' });
      await page.waitForFunction(() => document.querySelector('#client-profile-dialog .crm-liked img.crm-thumb:not(.is-placeholder)'));
      assert.equal(await found.locator('img.crm-thumb:not(.is-placeholder)').count(), 1);

      // 2. Preview fails: cozy placeholder, nothing saved, no error shown.
      await addLiked({ '#lf-address': '3 Broken Ave, Aledo, TX', '#lf-link': 'https://broken.example.com/x' });
      await page.waitForTimeout(400);
      assert.equal((await likedState('3 Broken')).thumbnail_url, null);
      const broken = page.locator('#client-profile-dialog .crm-liked', { hasText: '3 Broken' });
      assert.equal(await broken.locator('img.crm-thumb.is-placeholder').count(), 1);
      assert.match(await broken.locator('img.crm-thumb').getAttribute('src'), /crm-house-placeholder\.svg$/);

      // 3. Manual photo link.
      await addLiked({ '#lf-address': '4 Manual Ct, Aledo, TX', '#lf-photo': 'https://thumbs.test/manual.svg' });
      assert.equal((await likedState('4 Manual')).thumbnail_url, 'https://thumbs.test/manual.svg');
      await page.waitForFunction(() => [...document.querySelectorAll('#client-profile-dialog .crm-liked')].some((el) => el.textContent.includes('4 Manual') && el.querySelector('img.crm-thumb:not(.is-placeholder)')));
      // Changing a link later clears the old photo so the new link is previewed.
      await page.locator('#client-profile-dialog .crm-liked', { hasText: '4 Manual' }).locator('[data-edit-liked]').click();
      await page.waitForSelector('#liked-form-dialog[open]');
      assert.equal(await page.inputValue('#lf-photo'), 'https://thumbs.test/manual.svg');
      await page.fill('#lf-link', 'https://outside.example.com/home/4');
      await page.locator('#lf-link').dispatchEvent('change');
      assert.equal(await page.inputValue('#lf-photo'), '');
      await page.click('#liked-form-dialog [data-close-dialog="liked-form-dialog"]');

      // 4. Her own listing: her site's photo is used directly (no function call).
      const callsBefore = calls.length;
      await page.click('#client-profile-dialog [data-open-liked]');
      await page.waitForSelector('#liked-form-dialog[open]');
      await page.selectOption('#lf-listing', await page.$eval('#lf-listing option:nth-child(2)', (o) => o.value));
      await page.click('#btn-save-liked');
      await page.waitForFunction(() => [...document.querySelectorAll('#client-profile-dialog .crm-liked')].some((el) => el.querySelector('img.crm-thumb[src*="listing-fallback"]')));
      assert.equal(calls.length, callsBefore, 'no preview request for her own listing');

      // 5. Bad link text never reaches the function.
      assert.ok(!calls.some((u) => /javascript:/i.test(u)));

      // 6. Tours: her listing shows her photo; an outside tour link gets a preview; no link shows the placeholder.
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();
      await goTab(page, 'showings');
      const logTour = async (fill) => {
        await page.locator('[data-open-new-showing]:visible').first().click();
        await page.waitForSelector('#showing-form-dialog[open]');
        await page.selectOption('#sf-client-id', id);
        await fill();
        await page.locator('#showing-form-dialog button[type="submit"]').click();
        await page.waitForFunction(() => !document.querySelector('#showing-form-dialog[open]'));
      };
      await logTour(async () => {
        await page.selectOption('#sf-listing-source', 'custom');
        await page.fill('#sf-custom-addr', '21 Outside Rd');
        await page.fill('#sf-custom-link', 'https://outside.example.com/tour/21');
      });
      await page.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).showings.some((x) => x.property_address === '21 Outside Rd' && x.property_thumb_url), STORE_KEY);
      const tour = (await readState(page)).showings.find((x) => x.property_address === '21 Outside Rd');
      assert.equal(tour.property_listing_url, 'https://outside.example.com/tour/21');
      assert.equal(tour.property_thumb_url, 'https://thumbs.test/found.svg');
      await logTour(async () => {
        await page.selectOption('#sf-listing-source', 'custom');
        await page.fill('#sf-custom-addr', '22 Plain Rd');
      });
      const plain = page.locator('.crm-showing', { hasText: '22 Plain Rd' });
      assert.equal(await plain.locator('img.crm-showing-thumb.is-placeholder').count(), 1);
      await logTour(async () => {
        await page.selectOption('#sf-listing-source', await page.$eval('#sf-listing-source option:nth-child(2)', (o) => o.value));
      });
      assert.ok((await readState(page)).showings.some((x) => x.is_amberly_listing && /listing-fallback/.test(x.property_thumb_url || '')), "her listing tour keeps her site's photo");
      await shot(page, 'showings-thumbs', vp);
      await layoutChecks(page, 'showings thumbs', '#crm-view-root');
      await context.close();
    });

    it('Branding: Homeward name, cottage icon, manifest and service worker cache', async () => {
      const { page, context, errors } = await openCrm(vp);
      assert.match(await page.title(), /^Homeward/);
      const brand = await page.$$eval('.crm-brand-title', (els) => els.map((e) => e.textContent.trim()));
      assert.ok(brand.length >= 2 && brand.every((b) => b === 'Homeward'), `brand titles: ${brand}`);
      const mark = page.locator('.crm-brand-mark').first();
      assert.equal(await mark.getAttribute('src'), '/crm-brand-mark.png');
      assert.ok(await mark.evaluate((img) => img.complete && img.naturalWidth > 0), 'cottage mark loads');
      const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'crm-manifest.webmanifest'), 'utf8'));
      assert.equal(manifest.name, 'Homeward');
      assert.equal(manifest.short_name, 'Homeward');
      for (const icon of manifest.icons) assert.ok(fs.existsSync(path.join(ROOT, 'public', icon.src)), `icon ${icon.src} exists`);
      assert.ok(manifest.icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512'));
      const sw = fs.readFileSync(path.join(ROOT, 'public', 'crm-sw.js'), 'utf8');
      assert.match(sw, /homeward-crm-v3/);
      assert.ok(!(await page.locator('body').innerText()).includes('Amberly CRM'), 'old name not shown');
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Sign-in screen: short copy, forgot password, sign-up entry, local mode still works (screenshots saved)', async () => {
      // 1. Local mode (no Supabase): the screen renders, nothing breaks, demo mode stays on.
      const { page, context, errors } = await openCrm(vp);
      await page.locator('#btn-open-auth-gate').click();
      await page.waitForSelector('#auth-gate-dialog[open]');
      const text = await page.locator('#crm-supabase-login-form').innerText();
      assert.match(text, /Sign in/);
      assert.match(text, /Forgot password\?/);
      assert.ok(!/magic/i.test(text), 'no extra options besides the sign-up entry');
      assert.match(text, /Create an agent account/);
      await shot(page, 'signin', vp);
      await layoutChecks(page, 'sign-in', '#auth-gate-dialog');
      await page.fill('#auth-email', 'amberly@example.com');
      await page.fill('#auth-password', 'whatever1');
      await page.locator('#crm-supabase-login-form button[type="submit"]').click();
      await page.waitForFunction(() => /isn.t set up/i.test(document.getElementById('auth-login-error').textContent));
      await page.click('#btn-auth-forgot');
      await page.waitForFunction(() => /isn.t set up/i.test(document.getElementById('auth-login-error').textContent));
      await page.locator('#crm-supabase-login-form [data-close-dialog="auth-gate-dialog"]').click();
      assert.equal(await page.locator('#auth-gate-dialog[open]').count(), 0);
      assert.ok((await readState(page)).clients.length > 3, 'demo data intact');
      assert.deepEqual(errors, []);
      await context.close();

      // 2. With a (mocked) Supabase: wrong password, not on the owner list, forgot password, owner sign-in.
      const url = await startAuthServer();
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const p = await ctx.newPage();
      const seen = { recover: [], tokens: 0, owners: 0 };
      let ownerRows = [];
      await ctx.route(/crm-test\.supabase\.co/, async (route) => {
        const u = new URL(route.request().url());
        const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
        if (route.request().method() === 'OPTIONS') return json(200, {});
        if (u.pathname.endsWith('/auth/v1/token')) {
          seen.tokens += 1;
          const body = route.request().postDataJSON();
          if (body.password === 'wrong') return json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
          return json(200, { access_token: 'tok', refresh_token: 'ref', expires_in: 3600, user: { id: body.email.startsWith('owner') ? 'u-owner' : 'u-other', email: body.email, role: 'authenticated' } });
        }
        if (u.pathname.endsWith('/auth/v1/recover')) {
          seen.recover.push({ email: route.request().postDataJSON().email, redirect: u.searchParams.get('redirect_to') });
          return json(200, {});
        }
        if (u.pathname.endsWith('/rest/v1/owners')) {
          seen.owners += 1;
          return json(200, ownerRows);
        }
        return json(200, []);
      });
      await p.addInitScript(() => { window.__CRM_SUPPRESS_PROTOCOL_NAV__ = true; });
      await p.goto(`${url}/crm?login=1`);
      await p.waitForSelector('#auth-gate-dialog[open]');
      const submit = async (email, password) => {
        await p.fill('#auth-email', email);
        await p.fill('#auth-password', password);
        await p.locator('#crm-supabase-login-form button[type="submit"]').click();
      };
      await submit('owner@example.com', 'wrong');
      await p.waitForFunction(() => /wrong email or password/i.test(document.getElementById('auth-login-error').textContent));

      await submit('guest@example.com', 'right-pass');
      await p.waitForSelector('#crm-profile-form');
      assert.match(await p.textContent('#set-password-dialog-title'), /Set up your profile/);
      assert.equal(await p.evaluate(() => localStorage.getItem('amberly_crm_supabase_session_v1') || ''), '', 'no saved session until the profile exists');
      await shot(p, 'signin-onboard', vp);
      await p.click('#set-password-dialog [data-close-dialog="set-password-dialog"]');
      await p.click('#btn-open-auth-gate');
      await p.waitForSelector('#auth-gate-dialog[open]');

      await p.fill('#auth-email', 'owner@example.com');
      await p.click('#btn-auth-forgot');
      await p.waitForFunction(() => /reset link is on its way/i.test(document.getElementById('auth-login-info').textContent));
      assert.equal(seen.recover.length, 1);
      assert.equal(seen.recover[0].email, 'owner@example.com');
      assert.equal(seen.recover[0].redirect, `${url}/crm`);

      ownerRows = [{ user_id: 'u-owner' }];
      await submit('owner@example.com', 'right-pass');
      await p.waitForFunction(() => !document.querySelector('#auth-gate-dialog[open]'));
      await p.waitForFunction(() => /Signed in/.test(document.getElementById('crm-toast').textContent));
      await ctx.close();
    });

    it('Sign-up: email+password and magic link, onboarding validation, slug taken, workspace starts empty, profile edit, another agent never sees the first one\'s data', async () => {
      const url = await startAuthServer();
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const seen = { signup: [], otp: [], register: [], patch: [], lists: 0 };
      const db = { registered: false, slugTaken: true, profile: null };
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      await ctx.route(/crm-test\.supabase\.co/, async (route) => {
        const u = new URL(route.request().url());
        const method = route.request().method();
        const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
        if (method === 'OPTIONS') return json(200, {});
        if (u.pathname.endsWith('/auth/v1/signup')) { seen.signup.push(route.request().postDataJSON()); return json(200, { id: 'u-new', email: route.request().postDataJSON().email }); }
        if (u.pathname.endsWith('/auth/v1/otp')) { seen.otp.push(route.request().postDataJSON()); return json(200, {}); }
        if (u.pathname.endsWith('/auth/v1/token')) {
          const body = route.request().postDataJSON();
          return json(200, { access_token: 'tok-' + body.email, refresh_token: 'ref', expires_in: 3600, user: { id: body.email.startsWith('a@') ? 'u-a' : 'u-new', email: body.email, role: 'authenticated' } });
        }
        if (u.pathname.endsWith('/rpc/register_self')) {
          const args = route.request().postDataJSON();
          seen.register.push({ args, auth: route.request().headers().authorization, profile: route.request().headers()['content-profile'] });
          if (db.slugTaken) { db.slugTaken = false; return json(200, { ok: false, error: 'slug_taken' }); }
          db.registered = true;
          db.profile = { owner_id: 'u-new', slug: args.p_slug, display_name: args.p_display_name, brokerage: args.p_brokerage, phone: args.p_phone, public_email: args.p_public_email, website_url: args.p_website_url, listing_source_url: args.p_listing_source_url, area_label: args.p_area_label, service_areas: args.p_service_areas, brand: args.p_brand };
          return json(200, { ok: true, slug: args.p_slug });
        }
        if (u.pathname.endsWith('/rest/v1/owners')) return json(200, db.registered ? [{ user_id: 'u-new', slug: db.profile.slug, display_name: db.profile.display_name }] : []);
        if (u.pathname.endsWith('/rest/v1/agent_profiles')) {
          if (method === 'PATCH') { seen.patch.push(route.request().postDataJSON()); db.profile = { ...db.profile, ...route.request().postDataJSON() }; return json(200, [db.profile]); }
          return json(200, db.profile ? [db.profile] : []);
        }
        if (u.pathname.endsWith('/rest/v1/listings')) {
          seen.lists += 1;
          return json(200, db.registered ? [{ id: 'row-1', source_listing_id: 'L-1', slug: '1-test-ln', address: '1 Test Ln', city: 'Northfield', state: 'ST', zip: '00001', price: 425000, mls: 'T123', status: 'Active', beds: 3, baths: 2, photos: [], hero_index: 0, details: { attribution: { credit: 'Listing courtesy of Test MLS', disclaimer: 'Test MLS disclaimer text.' } } }] : []);
        }
        return json(200, []);
      });
      const p = await ctx.newPage();
      await p.addInitScript(() => { window.__CRM_SUPPRESS_PROTOCOL_NAV__ = true; });
      await p.goto(`${url}/crm?login=1`);
      await p.waitForSelector('#auth-gate-dialog[open]');

      // Sign-up entry: the demo shows only generic fake data before anyone signs in.
      const demoText = await p.evaluate(() => document.body.innerText);
      assert.ok(!/Amberly|Plyler|Weatherford|Judge Fite/i.test(demoText), 'no personal data in the demo');
      await p.click('[data-open-signup]');
      await p.waitForSelector('#crm-signup-form');
      await shot(p, 'signup', vp);
      await layoutChecks(p, 'sign-up', '#set-password-dialog');

      // Short password and bad email are caught before any request.
      await p.fill('#su-email', 'not-an-email');
      await p.click('#btn-signup');
      await p.waitForFunction(() => /valid email/i.test(document.getElementById('su-error').textContent));
      await p.fill('#su-email', 'new@example.com');
      await p.fill('#su-password', 'short');
      await p.click('#btn-signup');
      await p.waitForFunction(() => /8 characters/i.test(document.getElementById('su-error').textContent));
      assert.equal(seen.signup.length, 0);

      // Email + password: no session comes back, so "check your email" (same answer for any address).
      await p.fill('#su-password', 'long-enough-1');
      await p.click('#btn-signup');
      await p.waitForFunction(() => /Check your email/.test(document.getElementById('set-password-dialog-title').textContent));
      assert.deepEqual(seen.signup.map((s) => s.email), ['new@example.com']);
      await p.click('#set-password-dialog [data-close-dialog="set-password-dialog"]');

      // Magic link instead: asks Supabase to create the user.
      await p.click('#btn-open-auth-gate');
      await p.click('[data-open-signup]');
      await p.fill('#su-email', 'link@example.com');
      await p.click('#btn-signup-link');
      await p.waitForFunction(() => /Check your email/.test(document.getElementById('set-password-dialog-title').textContent));
      assert.equal(seen.otp.length, 1);
      assert.equal(seen.otp[0].create_user, true);
      await p.click('#set-password-dialog [data-close-dialog="set-password-dialog"]');

      // Someone with an account but no profile: sign in leads to onboarding.
      await p.click('#btn-open-auth-gate');
      await p.fill('#auth-email', 'new@example.com');
      await p.fill('#auth-password', 'long-enough-1');
      await p.locator('#crm-supabase-login-form button[type="submit"]').click();
      await p.waitForSelector('#crm-profile-form');
      await shot(p, 'onboard', vp);
      await layoutChecks(p, 'onboarding', '#set-password-dialog');

      // The web address follows the name until typed over.
      await p.fill('#pr-name', 'Jordan Rivera');
      assert.equal(await p.inputValue('#pr-slug'), 'jordan-rivera');
      // Validation, no request made.
      await p.fill('#pr-slug', 'admin');
      await p.click('#btn-save-profile');
      await p.waitForFunction(() => /reserved/i.test(document.getElementById('pr-error').textContent));
      await p.fill('#pr-slug', 'Bad Slug!');
      await p.click('#btn-save-profile');
      await p.waitForFunction(() => /letters, numbers/i.test(document.getElementById('pr-error').textContent));
      await p.fill('#pr-slug', 'jordan-rivera');
      await p.fill('#pr-source', 'http://insecure.example.com/listings');
      await p.click('#btn-save-profile');
      await p.waitForFunction(() => /https/i.test(document.getElementById('pr-error').textContent));
      assert.equal(seen.register.length, 0, 'invalid input never reaches the database');
      await p.fill('#pr-source', 'https://jordan.example.com/listings');
      await p.fill('#pr-brokerage', 'Maple Realty');
      await p.fill('#pr-areas', 'Northfield, Lakeview, Northfield');
      await p.fill('#pr-area-label', 'Northfield County');

      // Slug taken (mock says so on the first try), then success.
      await p.click('#btn-save-profile');
      await p.waitForFunction(() => /address is taken/i.test(document.getElementById('pr-error').textContent));
      await p.fill('#pr-slug', 'jordan-rivera-2');
      await p.click('#btn-save-profile');
      await p.waitForFunction(() => !document.querySelector('#set-password-dialog[open]'));
      await p.waitForFunction(() => /workspace is ready/i.test(document.getElementById('crm-toast').textContent));
      const last = seen.register[seen.register.length - 1];
      assert.equal(last.profile, 'crm', 'RPC goes to the crm schema');
      assert.equal(last.auth, 'Bearer tok-new@example.com', 'called as the signed-in user');
      assert.equal(last.args.p_slug, 'jordan-rivera-2');
      assert.deepEqual(last.args.p_service_areas, ['Northfield', 'Lakeview'], 'duplicates dropped');
      assert.equal(last.args.p_listing_source_url, 'https://jordan.example.com/listings');
      assert.ok(!('p_owner_id' in last.args) && !('owner_id' in last.args), 'the client never names the owner id');

      // New workspace: signed in, empty, their own name, no Amberly anywhere.
      const st = await readState(p);
      assert.equal(st.clients.length, 0, 'a new agent starts with no clients');
      assert.equal(st.showings.length, 0);
      assert.equal(await p.locator('#crm-demo-banner').isHidden(), true, 'no demo banner in a real workspace');
      const body = await p.evaluate(() => document.body.innerText + document.title);
      assert.ok(!/Amberly|Plyler|Weatherford|Judge Fite/i.test(body));
      assert.match(await p.title(), /Jordan Rivera/);
      assert.ok(seen.lists > 0, 'their own listings are requested');

      // Their own synced listings show up (not the demo ones), with the MLS credit and disclaimer.
      await goTab(p, 'showings');
      await p.waitForFunction(() => /1 Test Ln/.test(document.getElementById('crm-view-root').innerText));
      const showText = await p.locator('#crm-view-root').innerText();
      assert.match(showText, /Listing courtesy of Test MLS/);
      assert.match(showText, /Test MLS disclaimer text\./);
      assert.ok(!/Maple Bend|demo listing/i.test(showText));
      await shot(p, 'new-agent-listings', vp);

      // Edit profile: slug is read-only and never sent.
      await p.click('#btn-open-auth-gate');
      await p.click('#btn-edit-profile');
      await p.waitForSelector('#crm-profile-form[data-mode="edit"]');
      assert.equal(await p.locator('#pr-slug').count(), 0, 'web address cannot be changed');
      assert.equal(await p.inputValue('#pr-brokerage'), 'Maple Realty');
      await p.fill('#pr-phone', '(555) 555-0142');
      await p.click('#btn-save-profile');
      await p.waitForFunction(() => /Profile saved/.test(document.getElementById('crm-toast').textContent));
      const patch = seen.patch[seen.patch.length - 1];
      assert.equal(patch.phone, '(555) 555-0142');
      assert.ok(!('slug' in patch) && !('owner_id' in patch), 'slug and owner id are never sent on edit');

      // Another agent signing in on this device never sees the first agent's local data.
      await p.evaluate((k) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.clients.push({ id: 'c-private', full_name: 'Zed Private', stage: 'lead', areas: [], tags: [], must_haves: [], created_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-01T12:00:00Z' });
        localStorage.setItem(k, JSON.stringify(s));
      }, STORE_KEY);
      assert.ok((await readState(p)).clients.some((c) => c.id === 'c-private'));
      await p.goto(`${url}/crm`);
      await p.waitForSelector('#crm-view-root');
      await p.click('#btn-open-auth-gate');
      await p.click('#btn-auth-signout');
      assert.ok(!(await p.evaluate(() => document.body.innerText + document.title)).match(/Jordan Rivera/), 'profile cleared on sign-out');
      assert.ok(!JSON.stringify(await readState(p)).includes('Zed Private'), 'signed-out device does not keep the last agent\'s clients');
      assert.equal(await p.evaluate(() => localStorage.getItem('homeward_local_owner_v1')), 'u-new');
      db.registered = true;
      await p.click('#btn-open-auth-gate');
      await p.fill('#auth-email', 'a@example.com');
      await p.fill('#auth-password', 'right-pass');
      await p.locator('#crm-supabase-login-form button[type="submit"]').click();
      await p.waitForFunction(() => !document.querySelector('#auth-gate-dialog[open]') || document.querySelector('#crm-profile-form'));
      await p.waitForTimeout(500);
      const after = await readState(p);
      assert.ok(!after.clients.some((c) => c.id === 'c-private'), "agent B never sees agent A's local client");
      assert.ok(!JSON.stringify(after).includes('Zed Private'));
      await ctx.close();
    });

    it('Cloud mode: photo upload and custom follow-up fields stay hidden until the migration is in; photos then use signed URLs', async () => {
      const url = await startAuthServer();
      const run = async (withMigration) => {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const sent = { clientWrites: [], storage: [] };
        const row = { id: 'c-cloud-1', owner_id: 'u-owner', full_name: 'Pat Cloud', stage: 'lead', check_in_interval_days: 7, last_contacted_at: null, created_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-01T12:00:00Z', areas: [], tags: [], must_haves: [], ...(withMigration ? { avatar_path: 'u-owner/c-cloud-1.webp', followup_label: null, next_followup_on: null, next_followup_label: null } : {}) };
        const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        await ctx.route(/crm-test\.supabase\.co/, async (route) => {
          const u = new URL(route.request().url());
          const method = route.request().method();
          const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
          if (method === 'OPTIONS') return json(200, {});
          if (u.pathname.endsWith('/auth/v1/user')) return method === 'PUT' ? json(200, {}) : json(200, { id: 'u-owner', email: 'owner@example.com', role: 'authenticated' });
          if (u.pathname.endsWith('/rest/v1/owners')) return json(200, [{ user_id: 'u-owner' }]);
          if (u.pathname.endsWith('/rest/v1/clients')) {
            if (method === 'GET') return json(200, [row]);
            sent.clientWrites.push(route.request().postDataJSON());
            return json(200, []);
          }
          if (u.pathname.includes('/storage/v1/object/sign/crm-avatars/') && method === 'GET') {
            return route.fulfill({ status: 200, contentType: 'image/svg+xml', headers: cors, body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#0f5e5c"/></svg>' });
          }
          if (u.pathname.endsWith('/storage/v1/object/sign/crm-avatars')) {
            sent.storage.push('sign');
            return json(200, [{ path: 'u-owner/c-cloud-1.webp', signedURL: '/object/sign/crm-avatars/u-owner/c-cloud-1.webp?token=t0k', error: null }]);
          }
          return json(200, []);
        });
        const page = await ctx.newPage();
        await page.addInitScript(() => { window.__CRM_SUPPRESS_PROTOCOL_NAV__ = true; });
        await page.goto(`${url}/crm#access_token=tok&refresh_token=ref&expires_in=3600&type=invite`);
        await page.waitForSelector('#set-password-dialog[open]');
        await page.fill('#sp-password', 'long-enough-1');
        await page.fill('#sp-confirm', 'long-enough-1');
        await page.click('#btn-save-password');
        await page.waitForFunction(() => !document.querySelector('#set-password-dialog[open]'));
        await goTab(page, 'clients');
        await page.waitForSelector('[data-client-card-id="c-cloud-1"]');
        await page.waitForFunction(() => /Synced/.test(document.body.innerText) || true);
        await page.waitForTimeout(600);
        await openProfile(page, 'c-cloud-1');
        return { ctx, page, sent };
      };

      let { ctx, page, sent } = await run(false);
      assert.equal(await page.locator('#photo-panel').count(), 0, 'no photo upload before the migration');
      assert.equal(await page.locator('#fu-next-label, #fu-default-label').count(), 0, 'no custom label fields before the migration');
      await expandDisclosure(page, '#followup-panel');
      assert.equal(await page.locator('#profile-interval-input').count(), 1, 'cadence still editable');
      await page.fill('#profile-interval-input', '21');
      await page.click('[data-save-interval]');
      await page.waitForTimeout(500);
      for (const body of sent.clientWrites.flat()) {
        for (const k of ['avatar_path', 'followup_label', 'next_followup_on', 'next_followup_label', 'avatar_data_url', '_clear_cols']) assert.ok(!(k in body), `${k} is never sent before the migration`);
      }
      await ctx.close();

      ({ ctx, page, sent } = await run(true));
      assert.equal(await page.locator('#photo-panel').count(), 1, 'photo upload appears once the column exists');
      assert.equal(await page.locator('#fu-next-label').count(), 1);
      await page.locator('#client-profile-dialog [data-close-dialog="client-profile-dialog"]').first().click();
      await page.waitForFunction(() => !document.querySelector('#client-profile-dialog[open]'));
      await page.waitForSelector('[data-client-card-id="c-cloud-1"] .crm-avatar-img');
      assert.match(await page.getAttribute('[data-client-card-id="c-cloud-1"] .crm-avatar-img', 'src'), /\/storage\/v1\/object\/sign\/crm-avatars\/u-owner\/c-cloud-1\.webp\?token=t0k$/);
      assert.deepEqual(sent.storage, ['sign']);
      await ctx.close();
    });

    it('Invite / reset link: set-password screen, validation, owner sign-in, no-profile-yet goes to onboarding, expired link (screenshots saved)', async () => {
      const url = await startAuthServer();
      const open = async ({ owner, hash }) => {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const calls = { put: [] };
        await ctx.route(/crm-test\.supabase\.co/, async (route) => {
          const u = new URL(route.request().url());
          const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
          if (route.request().method() === 'OPTIONS') return json(200, {});
          if (u.pathname.endsWith('/auth/v1/user')) {
            if (route.request().method() === 'PUT') { calls.put.push(route.request().postDataJSON()); return json(200, {}); }
            return json(200, { id: owner ? 'u-owner' : 'u-other', email: owner ? 'owner@example.com' : 'guest@example.com', role: 'authenticated' });
          }
          if (u.pathname.endsWith('/rest/v1/owners')) return json(200, owner ? [{ user_id: 'u-owner' }] : []);
          return json(200, []);
        });
        const page = await ctx.newPage();
        await page.addInitScript(() => { window.__CRM_SUPPRESS_PROTOCOL_NAV__ = true; });
        await page.goto(`${url}/crm${hash}`);
        return { ctx, page, calls };
      };

      // Invite for an owner.
      let { ctx, page, calls } = await open({ owner: true, hash: '#access_token=tok&refresh_token=ref&expires_in=3600&type=invite' });
      await page.waitForSelector('#set-password-dialog[open]');
      assert.equal(await page.evaluate(() => window.location.hash), '', 'token removed from the address bar');
      assert.match(await page.textContent('#set-password-dialog-title'), /Welcome/);
      assert.match(await page.textContent('#set-password-dialog'), /owner@example\.com/);
      await shot(page, 'set-password', vp);
      await layoutChecks(page, 'set password', '#set-password-dialog');
      await page.fill('#sp-password', 'short');
      await page.fill('#sp-confirm', 'short');
      await page.click('#btn-save-password');
      assert.match(await page.textContent('#sp-error'), /8 characters/);
      await page.fill('#sp-password', 'long-enough-1');
      await page.fill('#sp-confirm', 'different-1');
      await page.click('#btn-save-password');
      assert.match(await page.textContent('#sp-error'), /don.t match/);
      assert.equal(calls.put.length, 0, 'nothing saved while invalid');
      await page.fill('#sp-confirm', 'long-enough-1');
      await page.click('#btn-save-password');
      await page.waitForFunction(() => !document.querySelector('#set-password-dialog[open]'));
      assert.deepEqual(calls.put, [{ password: 'long-enough-1' }]);
      await page.waitForFunction(() => /signed in/i.test(document.getElementById('crm-toast').textContent));
      await ctx.close();

      // Reset link for someone who is not on the owner list.
      ({ ctx, page, calls } = await open({ owner: false, hash: '#access_token=tok&refresh_token=ref&expires_in=3600&type=recovery' }));
      await page.waitForSelector('#set-password-dialog[open]');
      assert.match(await page.textContent('#set-password-dialog-title'), /Reset password/);
      await page.fill('#sp-password', 'long-enough-1');
      await page.fill('#sp-confirm', 'long-enough-1');
      await page.click('#btn-save-password');
      await page.waitForSelector('#crm-profile-form');
      assert.equal(calls.put.length, 1, 'their new password is saved, then onboarding starts');
      assert.equal(await page.evaluate(() => localStorage.getItem('amberly_crm_supabase_session_v1') || ''), '', 'no saved session until the profile exists');
      await shot(page, 'signin-onboard-link', vp);
      await ctx.close();

      // Expired link.
      ({ ctx, page } = await open({ owner: true, hash: '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' }));
      await page.waitForSelector('#set-password-dialog[open]');
      assert.match(await page.textContent('#set-password-dialog'), /link has expired/i);
      await page.click('[data-open-signin]');
      await page.waitForSelector('#auth-gate-dialog[open]');
      await ctx.close();
    });

    /* ---------- Seller stages and the seller listing link ---------- */

    it('Seller stages: Pipeline has Buyers and Sellers tabs, six seller stages, counts match the cards, a stage filter jumps to its tab', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'pipeline');
      const buyerKeys = ['lead', 'touring', 'offer', 'under_contract', 'closed'];
      const sellerKeys = ['seller_lead', 'listing_appt', 'listing_prep', 'seller_active', 'seller_under_contract', 'seller_closed'];
      const live = (await readState(page)).clients.filter((c) => c.stage !== 'lost_archived');
      const inKeys = (keys) => live.filter((c) => keys.includes(c.stage)).length;

      assert.equal(await page.locator('.crm-pipe-tab').count(), 2);
      assert.equal((await page.locator('[data-pipeline-tab="buyers"] span').first().textContent()).trim(), 'Buyers');
      assert.equal((await page.locator('[data-pipeline-tab="sellers"] span').first().textContent()).trim(), 'Sellers');
      assert.equal(Number(await page.textContent('[data-pipeline-count="buyers"]')), inKeys(buyerKeys));
      assert.equal(Number(await page.textContent('[data-pipeline-count="sellers"]')), inKeys(sellerKeys));
      assert.equal(await page.getAttribute('[data-pipeline-tab="buyers"]', 'aria-selected'), 'true', 'Buyers is the default tab');
      for (const el of await page.locator('.crm-pipe-tab').all()) assert.ok((await el.boundingBox()).height >= 43.5, 'tabs are 44px tall');

      const columnKeys = () => page.$$eval(vp.mobile ? '.crm-stage-tab' : '.crm-kcol', (els, mobile) => els.map((e) => e.getAttribute(mobile ? 'data-mobile-stage-tab' : 'data-kanban-col')), vp.mobile);
      assert.deepEqual(await columnKeys(), buyerKeys);

      await page.click('[data-pipeline-tab="sellers"]');
      await page.waitForSelector('[data-pipeline-tab="sellers"][aria-selected="true"]');
      assert.deepEqual(await columnKeys(), sellerKeys);
      if (!vp.mobile) {
        const titles = await page.$$eval('.crm-kcol-title', (els) => els.map((e) => e.textContent.trim()));
        assert.deepEqual(titles, ['Lead', 'Listing appt', 'Listing prep', 'Active', 'Under contract', 'Closed']);
      }
      // Counts match the cards in every seller column.
      for (const key of sellerKeys) {
        let badge;
        let cards;
        if (vp.mobile) {
          await page.click(`.crm-stage-tab[data-mobile-stage-tab="${key}"]`);
          badge = Number(await page.textContent(`.crm-stage-tab[data-mobile-stage-tab="${key}"] [data-stage-count]`));
          cards = await page.locator('.crm-mobile-pipeline-list [data-client-card-id]').count();
        } else {
          badge = Number(await page.textContent(`.crm-kcol[data-kanban-col="${key}"] [data-stage-count]`));
          cards = await page.locator(`.crm-kcol[data-kanban-col="${key}"] .crm-kcard`).count();
        }
        assert.equal(badge, cards, `${key}: badge vs cards`);
        assert.equal(badge, live.filter((c) => c.stage === key).length, `${key}: matches the data`);
      }
      // Hannah (Seller, Listing prep) is on the Sellers board and not on the Buyers one.
      const hannah = 'demo-client-hannah-prescott';
      if (vp.mobile) await page.click('.crm-stage-tab[data-mobile-stage-tab="listing_prep"]');
      const seen = vp.mobile ? '.crm-mobile-pipeline-list' : '.crm-kcol[data-kanban-col="listing_prep"]';
      assert.equal(await page.locator(`${seen} [data-client-card-id="${hannah}"]`).count(), 1);
      await shot(page, 'pipeline-sellers', vp);
      await layoutChecks(page, 'pipeline sellers');

      // The stage filter lists both pipelines (seller ones tagged) and jumps to the right tab.
      await openFilters(page);
      const filterLabels = await page.$$eval('#crm-filter-stage option', (os) => os.map((o) => o.textContent.trim()));
      assert.equal(filterLabels.length, 12);
      for (const want of ['All stages', 'Lead', 'Seller: Lead', 'Seller: Listing appt', 'Seller: Listing prep', 'Seller: Active', 'Seller: Under contract', 'Seller: Closed', 'Touring', 'Closed']) assert.ok(filterLabels.includes(want), want);
      await page.selectOption('#crm-filter-stage', 'touring');
      await page.waitForSelector('[data-pipeline-tab="buyers"][aria-selected="true"]');
      await page.selectOption('#crm-filter-stage', 'listing_prep');
      await page.waitForSelector('[data-pipeline-tab="sellers"][aria-selected="true"]');
      if (!vp.mobile) assert.deepEqual(await columnKeys(), ['listing_prep'], 'only the filtered seller stage');
      await page.selectOption('#crm-filter-stage', 'all');
      assert.deepEqual(await columnKeys(), sellerKeys);
      await page.click('[data-pipeline-tab="buyers"]');
      await page.waitForSelector('[data-pipeline-tab="buyers"][aria-selected="true"]');
      assert.deepEqual(await columnKeys(), buyerKeys);
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Seller stages: client form follows the role (Buyer, Seller, Buyer & Seller), Their listing picks or types an address and link', async () => {
      const { page, context } = await openCrm(vp);
      const openForm = async () => {
        await openAddClient(page);
      };
      const stageValues = () => page.$$eval('#cf-stage option', (o) => o.map((x) => x.value));
      const buyerKeys = ['lead', 'touring', 'offer', 'under_contract', 'closed'];
      const sellerKeys = ['seller_lead', 'listing_appt', 'listing_prep', 'seller_active', 'seller_under_contract', 'seller_closed'];

      await openForm();
      assert.deepEqual(await stageValues(), buyerKeys);
      assert.equal(await page.locator('#cf-seller-listing').isVisible(), false, 'no listing field for buyers');
      await page.selectOption('#cf-role', 'Seller');
      assert.deepEqual(await stageValues(), sellerKeys);
      assert.equal(await page.inputValue('#cf-stage'), 'seller_lead');
      assert.equal(await page.locator('#cf-seller-listing').isVisible(), true);
      const pickLabels = await page.$$eval('#cf-sl-pick option', (o) => o.map((x) => x.textContent.trim()));
      assert.equal(pickLabels[0], 'None yet');
      assert.equal(pickLabels[pickLabels.length - 1], 'Another address');
      assert.ok(pickLabels.some((l) => /412 Maple Street/.test(l)), 'synced listings are in the picker');
      assert.equal(await page.locator('#cf-sl-custom').isVisible(), false);
      await shot(page, 'client-form-seller', vp);
      await layoutChecks(page, 'seller client form', '#client-form-dialog');

      // Typed address needs an address and a sane link.
      await page.fill('#cf-full-name', 'Sage Seller');
      await page.selectOption('#cf-sl-pick', 'custom');
      assert.equal(await page.locator('#cf-sl-custom').isVisible(), true);
      await page.click('#btn-save-client-submit');
      assert.match(await page.textContent('#cf-error'), /Add the address/);
      assert.equal(await page.locator('#client-form-dialog[open]').count(), 1, 'stays open on a mistake');
      await page.fill('#cf-sl-address', '12 Test Way');
      await page.fill('#cf-sl-url', 'ftp://nope');
      await page.click('#btn-save-client-submit');
      assert.match(await page.textContent('#cf-error'), /link looks off/);
      await page.fill('#cf-sl-url', 'https://example.com/12-test-way');
      await page.click('#btn-save-client-submit');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      let sage = await clientByName(page, 'Sage Seller');
      assert.equal(sage.client_role, 'Seller');
      assert.equal(sage.stage, 'seller_lead');
      assert.equal(sage.seller_listing_address, '12 Test Way');
      assert.equal(sage.seller_listing_url, 'https://example.com/12-test-way');
      assert.ok(!sage.seller_listing_id);

      // Edit: Buyer & Seller shows both lists (seller ones tagged), the stage is kept.
      await goTab(page, 'clients');
      await openProfile(page, sage.id);
      await page.locator('#client-profile-dialog [data-edit-client]').first().click();
      await page.waitForSelector('#client-form-dialog[open]');
      assert.equal(await page.inputValue('#cf-sl-pick'), 'custom');
      assert.equal(await page.inputValue('#cf-sl-address'), '12 Test Way');
      await page.selectOption('#cf-role', 'Buyer & Seller');
      assert.deepEqual(await stageValues(), [...buyerKeys, ...sellerKeys]);
      assert.equal(await page.inputValue('#cf-stage'), 'seller_lead', 'stage kept');
      const both = await page.$$eval('#cf-stage option', (o) => o.map((x) => x.textContent.trim()));
      assert.ok(both.includes('Seller: Closed') && both.includes('Lead'));
      assert.equal(await page.locator('#cf-seller-listing').isVisible(), true);
      // Back to Buyer: stage maps to the buyer one, the listing field goes away and its values clear.
      await page.selectOption('#cf-role', 'Buyer');
      assert.deepEqual(await stageValues(), buyerKeys);
      assert.equal(await page.inputValue('#cf-stage'), 'lead');
      assert.equal(await page.locator('#cf-seller-listing').isVisible(), false);
      await page.click('#btn-save-client-submit');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      sage = await clientByName(page, 'Sage Seller');
      assert.equal(sage.client_role, 'Buyer');
      assert.equal(sage.stage, 'lead');
      assert.ok(!sage.seller_listing_address && !sage.seller_listing_url, 'a buyer carries no listing');
      await context.close();
    });

    it('Seller stages: stage menu shows six colored seller stages, Buyer & Seller shows both, move asks to confirm', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'clients');
      const hannah = 'demo-client-hannah-prescott';
      const colton = 'demo-client-colton-mercer';
      const card = (id) => page.locator(`[data-client-card-id="${id}"]`).first();
      const stage = async (id) => (await clientById(page, id)).stage;
      assert.equal((await card(hannah).locator('.crm-ms-trigger').first().textContent()).trim(), 'Listing prep');
      assert.deepEqual(await nativeSelectsLeft(page), [], 'every select is themed');

      await card(hannah).locator('.crm-ms-trigger').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await card(hannah).locator('.crm-ms-trigger').first().click();
      const menu = page.locator('.crm-ms-menu');
      await menu.waitFor();
      assert.deepEqual(await menu.locator('.crm-ms-opt-text').allTextContents(), ['Lead', 'Listing appt', 'Listing prep', 'Active', 'Under contract', 'Closed']);
      assert.equal(await menu.locator('.crm-ms-dot').count(), 6);
      const colors = await menu.locator('.crm-ms-dot').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
      assert.equal(new Set(colors).size, 6, 'each seller stage has its own color');
      assert.equal((await menu.locator('[role=option][aria-selected=true] .crm-ms-opt-text').textContent()).trim(), 'Listing prep');
      await shot(page, 'stage-menu-seller', vp);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });

      // Cancel keeps the stage, Move changes it.
      await chooseStage(page, hannah, 'Listing appt', 'cancel');
      assert.equal(await stage(hannah), 'listing_prep');
      assert.equal((await card(hannah).locator('.crm-ms-trigger').first().textContent()).trim(), 'Listing prep', 'pill snaps back');
      await chooseStage(page, hannah, 'Listing appt');
      assert.equal(await stage(hannah), 'listing_appt');
      await chooseStage(page, hannah, 'Closed');
      assert.equal(await stage(hannah), 'seller_closed');
      assert.equal(await page.locator('#purchased-form, #crm-purchased-dialog[open]').count(), 0, 'a seller closing does not ask for a purchased home');

      // Buyer & Seller: both lists in one menu, seller ones tagged.
      await card(colton).locator('.crm-ms-trigger').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await card(colton).locator('.crm-ms-trigger').first().click();
      await menu.waitFor();
      const texts = await menu.locator('.crm-ms-opt-text').allTextContents();
      assert.equal(texts.length, 11);
      assert.ok(texts.includes('Seller: Lead') && texts.includes('Offer') && texts.includes('Seller: Closed'));
      assert.equal(await menu.locator('.crm-ms-dot').count(), 11);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      await chooseStage(page, colton, 'Seller: Active');
      assert.equal(await stage(colton), 'seller_active');
      assert.equal((await card(colton).locator('.crm-ms-trigger').first().textContent()).trim(), 'Seller: Active');

      // Pipeline: Colton moved to the Sellers board.
      await goTab(page, 'pipeline');
      await page.click('[data-pipeline-tab="sellers"]');
      if (vp.mobile) await page.click('.crm-stage-tab[data-mobile-stage-tab="seller_active"]');
      const where = vp.mobile ? '.crm-mobile-pipeline-list' : '.crm-kcol[data-kanban-col="seller_active"]';
      assert.equal(await page.locator(`${where} [data-client-card-id="${colton}"]`).count(), 1);
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Seller listing: thumbnail, status and address on the card and profile, a synced status suggests the next stage (confirm or cancel), edit and clear', async () => {
      const { page, context, errors } = await openCrm(vp);
      await goTab(page, 'clients');
      const id = 'demo-client-hannah-prescott';
      const card = () => page.locator(`[data-client-card-id="${id}"]`).first();
      const strip = () => card().locator('[data-seller-listing]');
      const stage = async () => (await clientById(page, id)).stage;

      assert.equal(await strip().count(), 1);
      assert.match(await strip().textContent(), /412 Maple Street/);
      assert.match(await strip().textContent(), /Active/);
      assert.equal(await strip().locator('.crm-thumb-sm').count(), 1, 'listing thumbnail');
      assert.equal(await page.locator('[data-client-card-id="demo-client-sarah-jenkins"] [data-seller-listing]').count(), 0, 'buyers have no listing strip');
      await strip().scrollIntoViewIfNeeded();
      await shot(page, 'seller-listing-card', vp);
      await layoutChecks(page, 'seller listing card');

      // The listing says Active; she is in Listing prep, so it suggests Active.
      const suggest = card().locator('[data-apply-stage-suggestion]');
      assert.equal(await suggest.count(), 1);
      assert.match((await suggest.textContent()).trim(), /^Move to Active\??$/);
      assert.ok((await suggest.boundingBox()).height >= 43.5);
      await suggest.click();
      await page.waitForSelector('#crm-confirm-dialog[open]');
      const text = await page.textContent('#crm-confirm-dialog');
      assert.match(text, /Move .* to Active\?/);
      assert.match(text, /The listing now shows Active\./);
      await page.locator('#crm-confirm-dialog [data-close-dialog="crm-confirm-dialog"]').last().click();
      await page.waitForFunction(() => !document.querySelector('#crm-confirm-dialog[open]'));
      assert.equal(await stage(), 'listing_prep', 'cancel changes nothing');
      assert.equal(await suggest.count(), 1, 'suggestion stays');

      await suggest.click();
      await page.waitForSelector('#crm-confirm-dialog[open]');
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction(() => !document.querySelector('#crm-confirm-dialog[open]'));
      assert.equal(await stage(), 'seller_active');
      assert.equal(await card().locator('[data-apply-stage-suggestion]').count(), 0, 'no suggestion once the stage matches');
      assert.equal((await card().locator('.crm-ms-trigger').first().textContent()).trim(), 'Active');

      // Profile: Their listing panel with thumbnail, address, price and status.
      await openProfile(page, id);
      const panel = page.locator('#client-profile-dialog #seller-listing-panel');
      assert.equal(await panel.count(), 1);
      const panelText = await panel.textContent();
      assert.match(panelText, /Their listing/);
      assert.match(panelText, /412 Maple Street/);
      assert.match(panelText, /Active/);
      assert.equal(await panel.locator('.crm-thumb').count(), 1);
      assert.equal(await page.locator('#client-profile-dialog [data-apply-stage-suggestion]').count(), 0);
      await shot(page, 'seller-listing-profile', vp);
      await layoutChecks(page, 'seller profile', '#client-profile-dialog');

      // Edit: the picker shows her synced listing; clear it.
      await panel.locator('[data-edit-client]').click();
      await page.waitForSelector('#client-form-dialog[open]');
      assert.equal(await page.inputValue('#cf-sl-pick'), 'row:demo-row-1');
      assert.equal(await page.inputValue('#cf-stage'), 'seller_active');
      await page.selectOption('#cf-sl-pick', '');
      await page.click('#btn-save-client-submit');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      let c = await clientById(page, id);
      assert.ok(!c.seller_listing_id);
      assert.equal(await strip().count(), 0, 'strip gone');
      await page.waitForSelector('#client-profile-dialog [data-seller-listing-panel="empty"]');
      assert.match(await page.textContent('#client-profile-dialog [data-seller-listing-panel="empty"]'), /Add listing/);

      // Add it back as a typed address and link: shows on the card and the profile, link opens in a new tab.
      await page.locator('#client-profile-dialog [data-seller-listing-panel="empty"] [data-edit-client]').click();
      await page.waitForSelector('#client-form-dialog[open]');
      await page.selectOption('#cf-sl-pick', 'custom');
      await page.fill('#cf-sl-address', '9 Elm Court');
      await page.fill('#cf-sl-url', 'https://example.com/9-elm-court');
      await page.click('#btn-save-client-submit');
      await page.waitForFunction(() => !document.querySelector('#client-form-dialog[open]'));
      c = await clientById(page, id);
      assert.equal(c.seller_listing_address, '9 Elm Court');
      assert.equal(c.seller_listing_url, 'https://example.com/9-elm-court');
      const link = page.locator('#client-profile-dialog #seller-listing-panel a.crm-addr-link');
      assert.equal(await link.getAttribute('href'), 'https://example.com/9-elm-court');
      assert.equal(await link.getAttribute('target'), '_blank');
      assert.match(await link.getAttribute('rel'), /noopener/);
      assert.equal(await strip().locator('a.crm-addr-link').count(), 1);
      assert.equal(await strip().locator('[data-apply-stage-suggestion]').count(), 0, 'a typed address has no status to suggest from');
      assert.deepEqual(errors, []);
      await context.close();
    });

    it('Cloud mode: seller listing link reads synced listings, suggests a stage from the status and saves it; Showings shows when listings last synced', async () => {
      const url = await startAuthServer();
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const writes = [];
      const reads = { linked: 0, active: 0, runs: 0 };
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const base = { owner_id: 'u-owner', check_in_interval_days: 7, last_contacted_at: null, created_at: '2026-10-01T12:00:00Z', updated_at: '2026-10-01T12:00:00Z', areas: [], tags: [], must_haves: [], client_role: 'Seller' };
      const clients = [
        { ...base, id: 'c-sell-1', full_name: 'Pending Peggy', stage: 'seller_active', seller_listing_id: 'row-1' },
        { ...base, id: 'c-sell-2', full_name: 'Gone Gary', stage: 'listing_prep', seller_listing_id: 'row-off' },
      ];
      const listing = (over) => ({ id: 'row-1', source_listing_id: 'L-1', slug: '1-test-ln', address: '1 Test Ln', city: 'Northfield', state: 'ST', zip: '00001', price: 425000, mls: 'T123', status: 'Pending', beds: 3, baths: 2, photos: [], hero_index: 0, is_active: true, details: {}, ...over });
      const twoHoursAgo = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
      await ctx.route(/crm-test\.supabase\.co/, async (route) => {
        const u = new URL(route.request().url());
        const method = route.request().method();
        const json = (status, body) => route.fulfill({ status, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
        if (method === 'OPTIONS') return json(200, {});
        if (u.pathname.endsWith('/auth/v1/user')) return method === 'PUT' ? json(200, {}) : json(200, { id: 'u-owner', email: 'owner@example.com', role: 'authenticated' });
        if (u.pathname.endsWith('/rest/v1/owners')) return json(200, [{ user_id: 'u-owner', slug: 'pat', display_name: 'Pat Agent' }]);
        if (u.pathname.endsWith('/rest/v1/clients')) {
          if (method === 'GET') return json(200, clients);
          writes.push(route.request().postDataJSON());
          return json(200, []);
        }
        if (u.pathname.endsWith('/rest/v1/listings')) {
          if (u.searchParams.get('id')) { reads.linked += 1; return json(200, [listing({ id: 'row-off', source_listing_id: 'L-2', address: '2 Old Rd', status: 'Active', is_active: false })]); }
          reads.active += 1;
          return json(200, [listing()]);
        }
        if (u.pathname.endsWith('/rest/v1/listing_sync_runs')) { reads.runs += 1; return json(200, [{ status: 'success', started_at: twoHoursAgo, finished_at: twoHoursAgo, error: null, upserted_count: 1 }]); }
        return json(200, []);
      });
      const page = await ctx.newPage();
      await page.addInitScript(() => { window.__CRM_SUPPRESS_PROTOCOL_NAV__ = true; });
      await page.goto(`${url}/crm#access_token=tok&refresh_token=ref&expires_in=3600&type=invite`);
      await page.waitForSelector('#set-password-dialog[open]');
      await page.fill('#sp-password', 'long-enough-1');
      await page.fill('#sp-confirm', 'long-enough-1');
      await page.click('#btn-save-password');
      await page.waitForFunction(() => !document.querySelector('#set-password-dialog[open]'));
      await goTab(page, 'clients');
      await page.waitForSelector('[data-client-card-id="c-sell-1"] [data-seller-listing]');

      const peggy = page.locator('[data-client-card-id="c-sell-1"]').first();
      assert.match(await peggy.locator('[data-seller-listing]').textContent(), /1 Test Ln/);
      assert.match(await peggy.locator('[data-seller-listing]').textContent(), /Pending/);
      assert.match((await peggy.locator('[data-apply-stage-suggestion]').textContent()).trim(), /^Move to Under contract\??$/);
      // A listing that left the site still shows (fetched by id), says so, and suggests nothing.
      await page.waitForSelector('[data-client-card-id="c-sell-2"] [data-seller-listing]');
      const gary = page.locator('[data-client-card-id="c-sell-2"]').first();
      assert.match(await gary.locator('[data-seller-listing]').textContent(), /2 Old Rd/);
      assert.match(await gary.locator('[data-seller-listing]').textContent(), /Off the site/);
      assert.equal(await gary.locator('[data-apply-stage-suggestion]').count(), 0);
      assert.ok(reads.linked >= 1);

      // Accept the suggestion: the move is saved to the database.
      await peggy.locator('[data-apply-stage-suggestion]').click();
      await page.waitForSelector('#crm-confirm-dialog[open]');
      assert.match(await page.textContent('#crm-confirm-dialog'), /The listing now shows Pending\./);
      await page.click('#btn-confirm-dialog-accept');
      await page.waitForFunction(() => !document.querySelector('#crm-confirm-dialog[open]'));
      // Moving to Under contract opens the optional contract deadlines prompt; dismiss it to continue.
      await page.waitForSelector('#crm-under-contract-form');
      await page.click('#keydate-form-dialog [data-close-dialog="keydate-form-dialog"]');
      await page.waitForFunction(() => !document.querySelector('#keydate-form-dialog[open]'));
      await page.waitForTimeout(900);
      const sent = writes.flat().filter((b) => b && b.id === 'c-sell-1');
      assert.ok(sent.some((b) => b.stage === 'seller_under_contract'), `stage write sent: ${JSON.stringify(sent).slice(0, 300)}`);
      assert.equal(await peggy.locator('[data-apply-stage-suggestion]').count(), 0);

      // Showings: the sync indicator says when the listings last synced.
      await goTab(page, 'showings');
      await page.waitForSelector('[data-sync-indicator]');
      await page.waitForFunction(() => /Listings synced 2h ago/.test(document.querySelector('[data-sync-indicator]')?.textContent || ''));
      assert.ok(reads.runs >= 1);
      await shot(page, 'showings-sync', vp);
      await ctx.close();
    });
  });
}
