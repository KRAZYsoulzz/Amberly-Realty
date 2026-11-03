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

async function startServer() {
  if (baseUrl) return;
  const port = await freePort();
  const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  server = spawn(process.execPath, [viteBin, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    cwd: ROOT,
    // Supabase is switched off so tests can never reach a real project.
    env: { ...process.env, VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  baseUrl = `http://127.0.0.1:${port}`;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vite did not start in 40s')), 40000);
    server.stdout.on('data', (d) => {
      if (String(d).includes('Local:')) {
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
  await nav(page, tab).click();
  await page.waitForFunction((t) => document.getElementById('crm-view-root')?.getAttribute('data-view') === t, tab);
}

async function openFilters(page) {
  const toggle = page.locator('#btn-toggle-mobile-filters');
  if (await toggle.isVisible()) {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
}

async function openProfile(page, id, tab = 'overview') {
  await page.locator(`[data-client-card-id="${id}"] [data-open-profile]`).first().click();
  await page.waitForSelector('#client-profile-dialog[open]');
  if (tab !== 'overview') await page.locator(`#client-profile-dialog [data-profile-tab="${tab}"]`).click();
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
      [...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))),
    ),
  );
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${vp.width}.png`), ...opts });
}

function cardIds(page, scope) {
  return page.$$eval(`${scope} [data-client-card-id]`, (els) => els.map((e) => e.getAttribute('data-client-card-id')));
}

/* ---------- tests ---------- */

for (const vp of VIEWPORTS) {
  describe(`CRM @ ${vp.width}px`, () => {
    it('Today: each client once, order Overdue > Due today > New leads > Key dates, archived never shown', async () => {
      const { page, context, errors } = await openCrm(vp);
      await shot(page, 'today', vp);
      await shot(page, 'today-full', vp, { fullPage: true });
      const order = await page.$$eval('.crm-today-main section.crm-section', (els) => els.map((e) => e.id));
      assert.deepEqual(order, ['crm-sec-overdue', 'crm-sec-due', 'crm-sec-new', 'crm-sec-keydates']);

      const ids = await cardIds(page, '.crm-today-main');
      assert.ok(ids.length >= 5, 'expected several Today cards');
      assert.equal(new Set(ids).size, ids.length, `a client appears twice on Today: ${ids.join(',')}`);

      // Merged section: the old "Inquiries" section is gone.
      const headings = await page.$$eval('.crm-today-main .crm-h2', (els) => els.map((e) => e.textContent));
      assert.ok(!headings.some((h) => /inquir/i.test(h)), 'Inquiries section should be merged into New leads');

      // Precedence: Sarah is overdue AND has a birthday soon. She sits in Overdue with a key date chip.
      assert.equal(await page.locator('#crm-sec-overdue [data-client-card-id="demo-client-sarah-jenkins"]').count(), 1);
      assert.equal(await page.locator('#crm-sec-keydates [data-client-card-id="demo-client-sarah-jenkins"]').count(), 0);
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

      for (const channel of ['call', 'text', 'email']) {
        const before = (await readState(page)).contact_logs.filter((l) => l.client_id === id && l.channel === channel).length;
        if (!(await page.locator('#crm-contact-dialog[open]').count())) {
          await page.locator(`.crm-today-main [data-client-card-id="${id}"] [data-open-contact]`).first().click();
          await page.waitForSelector('#crm-contact-dialog[open]');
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
      await page.locator(`[data-client-card-id="${id}"] [data-open-contact]`).first().click();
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
      await page.locator(`[data-client-card-id="${id}"] [data-open-contact]`).first().click();
      assert.equal(await page.locator('#crm-contact-dialog [data-contact-row="call"].is-disabled').count(), 1);
      assert.equal(await page.locator('#crm-contact-dialog [data-contact-row="text"].is-disabled').count(), 1);
      assert.match(await page.locator('#crm-contact-dialog [data-contact-row="call"]').textContent(), /No phone/);
      await context.close();
    });

    it('Looking for / Must-haves: collapsed by default, expand, stay open after a re-render', async () => {
      const { page, context } = await openCrm(vp);
      assert.equal(await page.locator('details.crm-details[open]').count(), 0, 'all collapsed at start');
      const looking = page.locator('details[data-details-key$=":looking"]').first();
      const key = await looking.getAttribute('data-details-key');
      assert.ok((await looking.locator('.crm-details-body').textContent()).trim().length > 0, 'info kept inside');
      await looking.locator('summary').click();
      assert.equal(await page.locator(`details[data-details-key="${key}"]`).first().getAttribute('open') !== null, true);
      const must = page.locator('details[data-details-key$=":must"]').first();
      await must.locator('summary').click();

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
      assert.equal(baseTotal, state.clients.filter((c) => c.stage !== 'lost_archived').length);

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
      await page.selectOption('#crm-filter-area', 'Aledo');
      counts = await boardCounts();
      const aledoTotal = Object.values(counts).reduce((n, v) => n + v.cards, 0);
      assert.ok(aledoTotal > 0 && aledoTotal < baseTotal);
      for (const v of Object.values(counts)) assert.equal(v.badge, v.cards);
      await page.click('#btn-clear-filters');
      counts = await boardCounts();
      assert.equal(Object.values(counts).reduce((n, v) => n + v.cards, 0), baseTotal);

      if (vp.mobile) await page.locator('.crm-stage-tab[data-mobile-stage-tab="lead"]').click();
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
      assert.equal(await page.locator('#client-profile-dialog .crm-profile-bar [data-restore-client]').count(), 1);
      assert.equal(await page.locator('#client-profile-dialog #profile-stage-select').count(), 0);
      assert.match(await page.locator('#client-profile-dialog .crm-profile-bar').textContent(), /Lost/);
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
      await page.locator('#btn-header-add-client:visible, #btn-sidebar-new-client:visible').first().click();
      await page.waitForSelector('#client-form-dialog[open]');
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
      for (const tab of ['overview', 'notes', 'logs', 'showings', 'liked', 'keydates']) {
        await page.locator(`#client-profile-dialog [data-profile-tab="${tab}"]`).click();
        await layoutChecks(page, `profile ${tab}`, '#client-profile-dialog');
        if (tab === 'overview') await shot(page, 'profile-overview', vp);
      }
      await page.locator('#client-profile-dialog [data-profile-tab="liked"]').click();
      await shot(page, 'profile-liked', vp);
      await page.click('#client-profile-dialog [data-close-dialog="client-profile-dialog"]');
      await page.locator('[data-open-more]').first().click();
      await page.waitForSelector('#crm-more-dialog[open]');
      await layoutChecks(page, 'more sheet', '#crm-more-dialog');
      await shot(page, 'more-sheet', vp);
      await page.click('#crm-more-dialog [data-close-dialog="crm-more-dialog"]');
      await page.locator('#btn-header-add-client').click();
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
      await page.locator('#client-profile-dialog [data-profile-tab="logs"]').click();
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
      await page.selectOption(`[data-stage-select-client="${id}"]`, 'closed');
      await page.waitForFunction(() => /Closed/.test(document.getElementById('crm-toast').textContent));
      assert.equal((await clientById(page, id)).stage, 'closed');
      const kd = (await readState(page)).key_dates.filter((k) => k.client_id === id && k.date_type === 'closing_anniversary');
      assert.equal(kd.length, 1, 'anniversary created');
      assert.equal(await page.locator('#crm-confetti-canvas').count(), 1, 'confetti canvas created');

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
      await page.locator('#crm-more-dialog [data-snooze-client]').click();
      const c = await clientById(page, id);
      assert.ok(c.snoozed_until, 'snoozed_until set');
      assert.equal(await page.locator(`#crm-sec-overdue [data-client-card-id="${id}"], #crm-sec-due [data-client-card-id="${id}"]`).count(), 0, 'out of follow-ups');
      await context.close();
    });

    it('Safe view hides notes and tags; export button downloads a backup', async () => {
      const { page, context } = await openCrm(vp);
      const safeBtn = page.locator('#btn-header-safe-view:visible, #btn-sidebar-safe-view:visible').first();
      await safeBtn.click();
      assert.equal(await safeBtn.getAttribute('aria-pressed'), 'true');
      const text = await page.locator('#crm-view-root').innerText();
      assert.ok(!/#Pre-Approved/.test(text), 'tags hidden in safe view');
      await page.locator('#btn-open-auth-gate').click();
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-json')]);
      assert.match(download.suggestedFilename(), /^amberly-crm-backup-\d{4}-\d{2}-\d{2}\.json$/);
      await context.close();
    });
  });
}
