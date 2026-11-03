/**
 * Unit tests for the pure CRM logic: reason lines, custom follow-ups, Clients sort, photo helpers.
 * Run: node --test tests/crm/logic.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeFollowUpStatus } from '../../src/js/crm/models.js';
import { buildTodayBuckets } from '../../src/js/crm/today.js';
import { DEFAULT_SORT, SORT_OPTIONS, isSortKey, loadSort, nextFollowUpDate, saveSort, sortClients } from '../../src/js/crm/sort.js';
import { avatarPath, avatarSrc, hasAvatar, setSignedAvatarUrls } from '../../src/js/crm/avatars.js';

const TODAY = '2026-11-03';
const iso = (d) => `${d}T15:00:00.000Z`;
const client = (over = {}) => ({
  id: over.id || 'c1',
  full_name: 'Pat Example',
  stage: 'touring',
  check_in_interval_days: 7,
  last_contacted_at: iso('2026-10-20'),
  created_at: iso('2026-09-01'),
  ...over,
});
const state = (clients, extra = {}) => ({ clients, key_dates: [], showings: [], contact_logs: [], ...extra });
const reasonOf = (c, st = state([c])) => {
  const b = buildTodayBuckets(st, TODAY, st.clients);
  const item = [...b.overdue, ...b.dueToday, ...b.newLeads].find((x) => x.client.id === c.id);
  return item?.reason;
};

describe('reason line', () => {
  it('names the follow-up and its age', () => {
    const r = reasonOf(client());
    assert.match(r.primary.label, /^Follow-up \u00B7 \d+d late$/);
    assert.equal(r.primary.kind, 'followup');
  });
  it('uses the per-client label when set, and the one-off label over it', () => {
    assert.match(reasonOf(client({ followup_label: 'Monthly check-in' })).primary.label, /^Monthly check-in \u00B7 \d+d late$/);
    const c = client({ followup_label: 'Monthly check-in', next_followup_on: '2026-11-01', next_followup_label: 'Send closing gift' });
    assert.equal(reasonOf(c).primary.label, 'Send closing gift \u00B7 2d late');
  });
  it('one-off due today reads "due today"', () => {
    const c = client({ next_followup_on: TODAY, next_followup_label: 'Call lender' });
    assert.equal(reasonOf(c).primary.label, 'Call lender \u00B7 due today');
  });
  it('a never-contacted lead is "New lead not contacted"', () => {
    const c = client({ stage: 'lead', last_contacted_at: null, created_at: iso('2026-11-02') });
    assert.match(reasonOf(c).primary.label, /^New lead not contacted \u00B7 /);
  });
  it('shows the top reason plus a +N count', () => {
    const c = client({ last_contacted_at: iso('2026-10-10') });
    const st = state([c], {
      key_dates: [
        { id: 'k1', client_id: 'c1', date_type: 'birthday', label: 'Birthday', event_date: '1990-11-01', recurring_annual: true, reminder_days_before: 7 },
        { id: 'k2', client_id: 'c1', date_type: 'option_deadline', label: 'Option deadline', event_date: '2026-11-01', recurring_annual: false, reminder_days_before: 3 },
      ],
    });
    const r = reasonOf(c, st);
    assert.ok(r.more >= 1, `expected more reasons, got ${JSON.stringify(r.all.map((x) => x.label))}`);
    assert.equal(r.all.length, r.more + 1);
  });
});

describe('custom follow-up date', () => {
  it('overrides the cadence until contact', () => {
    assert.equal(computeFollowUpStatus(client({ next_followup_on: '2026-11-01' }), TODAY).status, 'overdue');
    assert.equal(computeFollowUpStatus(client({ next_followup_on: '2026-11-01' }), TODAY).overdueDays, 2);
    assert.equal(computeFollowUpStatus(client({ next_followup_on: TODAY }), TODAY).status, 'due_today');
    const later = computeFollowUpStatus(client({ next_followup_on: '2026-11-20', last_contacted_at: iso('2026-09-01') }), TODAY);
    assert.equal(later.status, 'upcoming');
    assert.equal(computeFollowUpStatus(client({ next_followup_on: null }), TODAY).status, 'overdue', 'no override: normal cadence');
  });
});

describe('Clients sort', () => {
  const a = client({ id: 'a', full_name: 'Zed', stage: 'closed', last_contacted_at: iso('2026-10-30'), created_at: iso('2026-10-01'), check_in_interval_days: 30 });
  const b = client({ id: 'b', full_name: 'Amy', stage: 'lead', last_contacted_at: null, created_at: iso('2026-10-20') });
  const c = client({ id: 'c', full_name: 'Moe', stage: 'offer', last_contacted_at: iso('2026-10-01'), created_at: iso('2026-08-01'), next_followup_on: '2026-11-25' });
  const st = state([a, b, c], {
    key_dates: [
      { id: 'k1', client_id: 'c', event_date: '2026-11-10', recurring_annual: false, reminder_days_before: 7 },
      { id: 'k2', client_id: 'a', event_date: '2020-11-05', recurring_annual: true, reminder_days_before: 7 },
      { id: 'k3', client_id: 'b', event_date: '2026-10-01', recurring_annual: false, reminder_days_before: 7 },
    ],
  });
  const ids = (key) => sortClients(st.clients, key, st, TODAY).map((x) => x.id).join('');
  it('has the six options, default next follow-up', () => {
    assert.deepEqual(SORT_OPTIONS.map((o) => o.label), ['Next follow-up', 'Name A-Z', 'Last contacted (oldest first)', 'Recently added', 'Stage', 'Key date soon']);
    assert.equal(DEFAULT_SORT, 'followup');
    assert.equal(isSortKey('nope'), false);
  });
  it('sorts each way', () => {
    assert.equal(ids('name'), 'bca'); // Amy, Moe, Zed
    assert.equal(ids('last_contacted'), 'bca'); // never, Oct 1, Oct 30
    assert.equal(ids('recent'), 'bac'); // Oct 20, Oct 1, Aug 1
    assert.equal(ids('stage'), 'bca'); // lead, offer, closed
    assert.equal(ids('followup'), 'bca'); // never contacted, then Nov 25, then Oct 30+30 = Nov 29
    assert.equal(ids('keydate'), 'acb'); // a: Nov 5, c: Nov 10, b: past one-off goes last
  });
  it('does not change the input array', () => {
    const before = st.clients.map((x) => x.id).join('');
    sortClients(st.clients, 'name', st, TODAY);
    assert.equal(st.clients.map((x) => x.id).join(''), before);
  });
  it('next follow-up date prefers the one-off, then snooze, then cadence', () => {
    assert.equal(nextFollowUpDate(c, TODAY), '2026-11-25');
    assert.equal(nextFollowUpDate(client({ snoozed_until: '2026-11-06' }), TODAY), '2026-11-06');
    assert.equal(nextFollowUpDate(client(), TODAY), '2026-10-27');
  });
  it('remembers the choice and ignores junk', () => {
    const mem = new Map();
    const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    assert.equal(loadSort(storage), DEFAULT_SORT);
    saveSort('stage', storage);
    assert.equal(loadSort(storage), 'stage');
    mem.set('amberly_crm_sort_v1', 'bogus');
    assert.equal(loadSort(storage), DEFAULT_SORT);
  });
});

describe('client photos', () => {
  it('path is {owner}/{client}.webp', () => {
    assert.equal(avatarPath('owner-1', 'client-9'), 'owner-1/client-9.webp');
  });
  it('local data URL wins, then the signed URL, else initials', () => {
    setSignedAvatarUrls(new Map([['c1', 'https://x.test/signed?token=t']]));
    assert.equal(avatarSrc({ id: 'c1' }), 'https://x.test/signed?token=t');
    assert.equal(avatarSrc({ id: 'c1', avatar_data_url: 'data:image/webp;base64,AA' }), 'data:image/webp;base64,AA');
    assert.equal(avatarSrc({ id: 'c2' }), '');
    assert.equal(hasAvatar({ avatar_path: 'o/c.webp' }), true);
    assert.equal(hasAvatar({}), false);
    setSignedAvatarUrls(new Map());
  });
});
