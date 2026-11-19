import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildClientVcard,
  buildDirectionsUrl,
  buildKeyDateIcs,
  buildListingShareSmsBody,
  buildSmsHref,
  buildSmsTemplates,
  matchBuyersForListing,
  parseClientsCsv,
  parseSharedListingText,
  triggerHaptic,
} from '../../src/js/crm/enrichments.js';
import { createCrmStore } from '../../src/js/crm/storage.js';
import { buildTodayNotifications, FOLLOWUP_ACTION_TYPE_ID } from '../../src/js/crm/notifications.js';
import {
  applyCrmStyle,
  computeTodayTouchProgress,
  CRM_STYLES,
  DEFAULT_CRM_STYLE,
  getCrmStyleMeta,
  loadCrmStyle,
  saveCrmStyle,
} from '../../src/js/crm/themes.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('SMS templates: context-aware for tour, upcoming key date, area, and seller role', () => {
  const buyer = {
    id: 'c1',
    full_name: 'Sarah Jenkins',
    phone: '(817) 555-0142',
    client_role: 'Buyer',
    stage: 'touring',
    areas: ['Aledo'],
  };
  const state = {
    showings: [
      { id: 's1', client_id: 'c1', property_address: '412 Oak Ridge Rd', showing_date: '2026-11-01' },
    ],
    key_dates: [
      {
        id: 'k1',
        client_id: 'c1',
        date_type: 'birthday',
        label: 'Birthday',
        event_date: '1990-11-08',
        recurring_annual: true,
      },
    ],
  };

  const tpls = buildSmsTemplates(buyer, state, '2026-11-03');
  assert.ok(tpls.length >= 3 && tpls.length <= 4);
  assert.ok(tpls.some((t) => t.id === 'tour' && t.body.includes('412 Oak Ridge Rd') && t.body.includes('Sarah')));
  assert.ok(tpls.some((t) => t.id === 'keydate' && /birthday/i.test(t.body)));
  assert.ok(tpls.some((t) => t.id === 'area' && t.body.includes('Aledo')));

  const href = buildSmsHref(buyer.phone, tpls[0].body);
  assert.match(href, /^sms:8175550142\?body=/);
  assert.ok(decodeURIComponent(href.split('?body=')[1]).includes('412 Oak Ridge Rd'));

  const seller = { id: 'c2', full_name: 'Colton Mercer', client_role: 'Seller', stage: 'seller_active' };
  const sellerTpls = buildSmsTemplates(seller, {}, '2026-11-03');
  assert.ok(sellerTpls.some((t) => t.id === 'listing' && t.body.includes('Colton')));
});

test('vCard (.vcf) export formats RFC 6350/3.0 contact card cleanly', () => {
  const vcf = buildClientVcard(
    {
      full_name: 'Elena Vance',
      phone: '(682) 555-0199',
      email: 'elena@example.com',
      client_role: 'Buyer',
      areas: ['Weatherford', 'Aledo'],
      min_price: 350000,
      max_price: 450000,
    },
    { agentLabel: 'Amberly Plyler Realty' },
  );
  assert.match(vcf, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
  assert.match(vcf, /N:Vance;Elena;;;/);
  assert.match(vcf, /FN:Elena Vance/);
  assert.match(vcf, /TEL;TYPE=CELL:6825550199/);
  assert.match(vcf, /EMAIL;TYPE=INTERNET:elena@example\.com/);
  assert.match(vcf, /NOTE:.*Amberly Plyler Realty.*Weatherford/);
  assert.match(vcf, /END:VCARD\r\n$/);
});

test('CSV import parser handles quoted commas, combined names, budgets, and skips blank rows', () => {
  const csv = [
    'Name,Phone,Email,Role,Areas,Budget,Tags,Notes',
    '"Jenkins, Sarah",(817) 555-0111,sarah@example.com,Buyer,"Aledo, Weatherford","$350k - $450k","Pre-approved; VA","Wants big yard, 3-car garage"',
    'Marcus Vance,6825550222,marcus@example.com,Seller,Hudson Oaks,$600000,Relocating,Needs listing photos',
    ',,,,,,,',
  ].join('\r\n');

  const { rows, skipped } = parseClientsCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(skipped, 0);
  assert.equal(rows[0].clientInput.full_name, 'Jenkins, Sarah');
  assert.deepEqual(rows[0].clientInput.areas, ['Aledo', 'Weatherford']);
  assert.equal(rows[0].clientInput.min_price, 350000);
  assert.equal(rows[0].clientInput.max_price, 450000);
  assert.deepEqual(rows[0].clientInput.tags, ['Pre-approved', 'VA']);
  assert.equal(rows[0].note, 'Wants big yard, 3-car garage');
  assert.equal(rows[1].clientInput.client_role, 'Seller');
  assert.equal(rows[1].clientInput.max_price, 600000);
});

test('Buyer <-> Listing auto-match filters by role, budget, beds/baths, and area', () => {
  const listing = {
    id: 'l-1',
    address: '7101 Horseshoe Bend Trail',
    city: 'Weatherford',
    state: 'TX',
    price: 425000,
    priceFormatted: '$425,000',
    beds: 4,
    baths: 3,
  };
  const clients = [
    { id: 'b1', full_name: 'Perfect Match', client_role: 'Buyer', stage: 'touring', min_price: 380000, max_price: 450000, min_beds: 3, min_baths: 2, areas: ['Weatherford'] },
    { id: 'b2', full_name: 'Wrong Area', client_role: 'Buyer', stage: 'touring', min_price: 380000, max_price: 450000, areas: ['Dallas'] },
    { id: 'b3', full_name: 'Too Expensive', client_role: 'Buyer', stage: 'lead', min_price: 200000, max_price: 300000, areas: ['Weatherford'] },
    { id: 'b4', full_name: 'Seller Only', client_role: 'Seller', stage: 'seller_active', min_price: 380000, max_price: 450000, areas: ['Weatherford'] },
    { id: 'b5', full_name: 'Archived Buyer', client_role: 'Buyer', stage: 'lost_archived', min_price: 380000, max_price: 450000, areas: ['Weatherford'] },
    { id: 'b6', full_name: 'Near Stretch', client_role: 'Buyer & Seller', stage: 'lead', min_price: 350000, max_price: 415000, min_beds: 4, areas: ['Weatherford'] },
  ];

  const matches = matchBuyersForListing(listing, clients);
  assert.deepEqual(
    matches.map((m) => m.client.id),
    ['b1', 'b6'],
  );
  assert.ok(matches[0].reasons.includes('In budget'));
  assert.ok(matches[0].reasons.includes('Weatherford'));

  const sms = buildListingShareSmsBody(clients[0], listing, 'https://homewardcrm.netlify.app/listings/horseshoe');
  assert.match(sms, /Hi Perfect/);
  assert.match(sms, /7101 Horseshoe Bend Trail/);
  assert.match(sms, /https:\/\/homewardcrm\.netlify\.app\/listings\/horseshoe/);
});

test('Directions URL, Key Date .ics export, Android Share parser, and haptics', () => {
  const dir = buildDirectionsUrl('412 Oak Ridge Rd', 'Aledo, TX');
  assert.equal(dir, 'https://www.google.com/maps/search/?api=1&query=412%20Oak%20Ridge%20Rd%2C%20Aledo%2C%20TX');
  assert.equal(buildDirectionsUrl(''), '');

  const ics = buildKeyDateIcs(
    {
      id: 'kd-42',
      label: 'Option deadline',
      event_date: '2026-11-15',
      recurring_annual: false,
      reminder_days_before: 2,
    },
    { full_name: 'Sarah Jenkins', phone: '8175550142' },
    '2026-11-03',
  );
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261115/);
  assert.match(ics, /DTEND;VALUE=DATE:20261116/);
  assert.match(ics, /SUMMARY:Sarah Jenkins: Option deadline/);
  assert.match(ics, /TRIGGER:-P2D/);
  assert.ok(!ics.includes('RRULE:FREQ=YEARLY'));

  const annualIcs = buildKeyDateIcs(
    { id: 'kd-bday', label: 'Birthday', event_date: '1990-11-20', recurring_annual: true, reminder_days_before: 7 },
    { full_name: 'Sarah Jenkins' },
    '2026-11-03',
  );
  assert.match(annualIcs, /RRULE:FREQ=YEARLY/);

  const zillow = parseSharedListingText(
    'Check out this home on Zillow: https://www.zillow.com/homedetails/412-Oak-Ridge-Rd-Aledo-TX-76008/123456_zpid/',
    '',
  );
  assert.equal(zillow.url, 'https://www.zillow.com/homedetails/412-Oak-Ridge-Rd-Aledo-TX-76008/123456_zpid/');
  assert.match(zillow.address, /412 Oak Ridge Rd Aledo TX 76008/);

  // Haptics never throw in headless Node
  assert.doesNotThrow(() => triggerHaptic(12));
});

test('storage.updateShowing updates feedback, rating, interest level, and date in place', () => {
  const prevWin = globalThis.window;
  const prevBc = globalThis.BroadcastChannel;
  const map = new Map();
  globalThis.BroadcastChannel = undefined;
  globalThis.window = {
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    },
    addEventListener: () => {},
  };
  try {
    const store = createCrmStore({ supabaseUrl: '', supabaseAnonKey: '' });
    store.init();
    const { client } = store.upsertClient({ full_name: 'Test Buyer', stage: 'touring' });
    const { showing } = store.addShowing({
      client_id: client.id,
      property_address: '101 Pine St',
      showing_date: '2026-11-01',
      rating: 3,
      interest_level: 'Maybe',
      feedback: 'Kitchen felt small',
    });

    const updated = store.updateShowing(showing.id, {
      showing_date: '2026-11-02',
      rating: 5,
      interest_level: 'Top Contender',
      feedback: 'Revisited — loved the backyard!',
    });
    assert.equal(updated.id, showing.id);
    assert.equal(updated.rating, 5);
    assert.equal(updated.interest_level, 'Top Contender');
    assert.equal(updated.showing_date, '2026-11-02');
    assert.equal(updated.feedback, 'Revisited — loved the backyard!');
    assert.equal(store.getState().showings.filter((s) => s.id === showing.id).length, 1);
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    globalThis.BroadcastChannel = prevBc;
  }
});

test('lock-screen follow-up notifications attach actionTypeId and Android manifest declares ACTION_SEND', () => {
  const items = buildTodayNotifications(
    {
      notification_prefs: { push_enabled: true, push_followups_enabled: true },
      clients: [
        {
          id: 'c-due',
          full_name: 'Sarah Jenkins',
          stage: 'touring',
          check_in_interval_days: 7,
          last_contacted_at: '2026-10-20T15:00:00Z',
        },
      ],
      key_dates: [],
    },
    '2026-11-03',
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].actionTypeId, FOLLOWUP_ACTION_TYPE_ID);

  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android\.intent\.action\.SEND/);
  assert.match(manifest, /text\/plain/);
});

test('visual style registry defaults to Pocket Planner, persists Classic fallback, computes touch dots, and syncs Android bars', () => {
  assert.equal(DEFAULT_CRM_STYLE, 'pocket');
  assert.ok(CRM_STYLES.some((s) => s.key === 'pocket'));
  assert.ok(CRM_STYLES.some((s) => s.key === 'classic'));
  assert.equal(getCrmStyleMeta('pocket').topBarColor, '#2F5D50');
  assert.equal(getCrmStyleMeta('pocket').lightTopIcons, false);
  assert.equal(getCrmStyleMeta('classic').topBarColor, '#F6F3EE');
  assert.equal(getCrmStyleMeta('unknown').key, 'pocket');

  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const map = new Map();
  let barArgs = null;
  let bodyAttr = '';
  globalThis.window = {
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
    },
    HomewardNative: {
      setSystemBars: (...args) => {
        barArgs = args;
      },
    },
  };
  globalThis.document = {
    body: {
      setAttribute: (k, v) => {
        if (k === 'data-style') bodyAttr = v;
      },
    },
    querySelector: () => null,
  };
  try {
    assert.equal(loadCrmStyle(), 'pocket');
    saveCrmStyle('classic');
    assert.equal(loadCrmStyle(), 'classic');
    applyCrmStyle('pocket');
    assert.equal(bodyAttr, 'pocket');
    assert.deepEqual(barArgs, ['#2F5D50', false, '#FDF9F4', true]);
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }

  const prog = computeTodayTouchProgress(
    {
      contact_logs: [
        { client_id: 'c1', contacted_at: '2026-11-03T15:00:00Z' },
        { client_id: 'c1', contacted_at: '2026-11-03T16:00:00Z' },
        { client_id: 'c2', contacted_at: '2026-11-03T17:00:00Z' },
      ],
    },
    '2026-11-03',
    3,
  );
  assert.equal(prog.done, 2);
  assert.equal(prog.total, 5);
  assert.equal(prog.filledDots, 2);
  assert.equal(prog.allDone, false);

  const mainJava = fs.readFileSync(
    path.join(root, 'android/app/src/main/java/com/amberlyplyler/crm/MainActivity.java'),
    'utf8',
  );
  assert.match(mainJava, /public void setSystemBars/);
  assert.match(mainJava, /statusBarScrim/);
});
