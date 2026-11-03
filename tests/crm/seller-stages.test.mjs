/**
 * Unit tests for seller stages and the seller listing link (pure logic, no browser, no database).
 * Run: node --test tests/crm/seller-stages.test.mjs
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_STAGES, BUYER_STAGES, SELLER_STAGES, STAGES, STAGE_DEFAULT_INTERVALS, STAGE_MAP, convertStage, defaultStageForRole, pipelineOf, roleKind,
  stageForRole, stageMenuLabel, stagesForClient, stagesForRole,
} from '../../src/js/crm/models.js';
import {
  NO_SELLER_LISTING, readSellerListingInput, resolveSellerListing, sellerListingPickHtml, sellerListingPickValue,
  stageOptionsHtmlForRole, statusToSellerStage, suggestSellerStage,
} from '../../src/js/crm/seller-listing.js';
import { buildTodayBuckets } from '../../src/js/crm/today.js';

describe('stages', () => {
  it('buyers keep their five stages, sellers get six of their own', () => {
    assert.deepEqual(BUYER_STAGES.map((s) => s.key), ['lead', 'touring', 'offer', 'under_contract', 'closed']);
    assert.deepEqual(SELLER_STAGES.map((s) => s.key), ['seller_lead', 'listing_appt', 'listing_prep', 'seller_active', 'seller_under_contract', 'seller_closed']);
    assert.deepEqual(SELLER_STAGES.map((s) => s.label), ['Lead', 'Listing appt', 'Listing prep', 'Active', 'Under contract', 'Closed']);
    assert.ok(SELLER_STAGES.every((s) => s.pipeline === 'sellers'));
    assert.ok(BUYER_STAGES.every((s) => s.pipeline === 'buyers'));
  });
  it('keys are unique, Archived is shared and not on the board', () => {
    const keys = STAGES.map((s) => s.key);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(ACTIVE_STAGES.length, 11);
    assert.ok(!ACTIVE_STAGES.some((s) => s.key === 'lost_archived'));
    assert.equal(pipelineOf('listing_prep'), 'sellers');
    assert.equal(pipelineOf('offer'), 'buyers');
    assert.equal(pipelineOf('nope'), null);
  });
  it('every seller stage has a check-in interval', () => {
    assert.deepEqual(SELLER_STAGES.map((s) => STAGE_DEFAULT_INTERVALS[s.key]), [7, 3, 5, 7, 5, 60]);
    assert.ok(STAGE_MAP.listing_prep);
  });
});

describe('roles', () => {
  it('reads the role wording', () => {
    assert.equal(roleKind('Buyer'), 'buyer');
    assert.equal(roleKind(undefined), 'buyer');
    assert.equal(roleKind('Seller'), 'seller');
    assert.equal(roleKind('Buyer & Seller'), 'both');
  });
  it('stages per role: buyer, seller, both', () => {
    assert.equal(stagesForRole('Buyer'), BUYER_STAGES);
    assert.equal(stagesForRole('Seller'), SELLER_STAGES);
    assert.equal(stagesForRole('Buyer & Seller').length, 11);
  });
  it('a client stuck on a stage outside the role keeps it in their list', () => {
    const list = stagesForClient({ client_role: 'Seller', stage: 'touring' });
    assert.ok(list.some((s) => s.key === 'touring'));
    assert.ok(list.some((s) => s.key === 'seller_lead'));
    assert.equal(stagesForClient({ client_role: 'Seller', stage: 'listing_prep' }), SELLER_STAGES);
  });
  it('converts to the nearest stage in the other pipeline', () => {
    assert.equal(convertStage('lead', 'sellers'), 'seller_lead');
    assert.equal(convertStage('touring', 'sellers'), 'listing_prep');
    assert.equal(convertStage('offer', 'sellers'), 'seller_active');
    assert.equal(convertStage('under_contract', 'sellers'), 'seller_under_contract');
    assert.equal(convertStage('closed', 'sellers'), 'seller_closed');
    assert.equal(convertStage('listing_appt', 'buyers'), 'lead');
    assert.equal(convertStage('seller_active', 'buyers'), 'offer');
    assert.equal(convertStage('seller_closed', 'buyers'), 'closed');
    assert.equal(convertStage('lost_archived', 'sellers'), 'lost_archived');
    assert.equal(convertStage('seller_lead', 'sellers'), 'seller_lead');
  });
  it('keeps a stage valid for the role', () => {
    assert.equal(stageForRole('', 'Seller'), 'seller_lead');
    assert.equal(stageForRole('', 'Buyer'), 'lead');
    assert.equal(stageForRole('touring', 'Seller'), 'listing_prep');
    assert.equal(stageForRole('seller_active', 'Buyer'), 'offer');
    assert.equal(stageForRole('seller_active', 'Buyer & Seller'), 'seller_active');
    assert.equal(stageForRole('touring', 'Buyer & Seller'), 'touring');
    assert.equal(stageForRole('lost_archived', 'Seller'), 'lost_archived');
    assert.equal(defaultStageForRole('Seller'), 'seller_lead');
  });
  it('tags seller stages only in combined menus', () => {
    assert.equal(stageMenuLabel('seller_active'), 'Active');
    assert.equal(stageMenuLabel('seller_active', true), 'Seller: Active');
    assert.equal(stageMenuLabel('lead', true), 'Lead');
  });
  it('form options follow the role and keep an odd current stage', () => {
    const vals = (html) => [...html.matchAll(/value="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(vals(stageOptionsHtmlForRole('Buyer', 'lead')), BUYER_STAGES.map((s) => s.key));
    assert.deepEqual(vals(stageOptionsHtmlForRole('Seller', 'seller_lead')), SELLER_STAGES.map((s) => s.key));
    assert.equal(vals(stageOptionsHtmlForRole('Buyer & Seller', 'lead')).length, 11);
    assert.match(stageOptionsHtmlForRole('Buyer & Seller', 'lead'), />Seller: Closed</);
    assert.match(stageOptionsHtmlForRole('Seller', 'seller_lead'), />Closed</);
    assert.ok(vals(stageOptionsHtmlForRole('Seller', 'touring')).includes('touring'));
    assert.match(stageOptionsHtmlForRole('Seller', 'listing_appt'), /value="listing_appt" selected/);
  });
});

describe('listing status suggests a seller stage', () => {
  it('maps the source wording', () => {
    assert.equal(statusToSellerStage('Active'), 'seller_active');
    assert.equal(statusToSellerStage('Coming Soon'), 'seller_active');
    assert.equal(statusToSellerStage('Pending'), 'seller_under_contract');
    assert.equal(statusToSellerStage('Active Under Contract'), 'seller_under_contract');
    assert.equal(statusToSellerStage('Contingent'), 'seller_under_contract');
    assert.equal(statusToSellerStage('Sold'), 'seller_closed');
    assert.equal(statusToSellerStage('Closed'), 'seller_closed');
    assert.equal(statusToSellerStage('Withdrawn'), null);
    assert.equal(statusToSellerStage(''), null);
    assert.equal(statusToSellerStage(null), null);
  });
  it('only moves forward, only for sellers', () => {
    const seller = (stage, role = 'Seller') => ({ client_role: role, stage });
    assert.equal(suggestSellerStage(seller('listing_prep'), 'Active'), 'seller_active');
    assert.equal(suggestSellerStage(seller('seller_active'), 'Active'), null);
    assert.equal(suggestSellerStage(seller('seller_under_contract'), 'Active'), null);
    assert.equal(suggestSellerStage(seller('seller_active'), 'Pending'), 'seller_under_contract');
    assert.equal(suggestSellerStage(seller('seller_lead'), 'Sold'), 'seller_closed');
    assert.equal(suggestSellerStage(seller('seller_closed'), 'Sold'), null);
    assert.equal(suggestSellerStage(seller('listing_prep'), 'Withdrawn'), null);
    assert.equal(suggestSellerStage(seller('lead', 'Buyer'), 'Active'), null);
    assert.equal(suggestSellerStage(seller('listing_prep', 'Buyer'), 'Active'), null);
    assert.equal(suggestSellerStage(seller('lead', 'Seller'), 'Active'), null, 'not on a seller stage yet');
    assert.equal(suggestSellerStage(seller('listing_prep', 'Buyer & Seller'), 'Active'), 'seller_active');
    assert.equal(suggestSellerStage(null, 'Active'), null);
  });
});

describe('resolveSellerListing', () => {
  const listing = { rowId: 'row-1', id: 'L-1', address: '412 Maple Street', city: 'Northfield', state: 'ST', priceFormatted: '$425,000', status: 'Pending', isActive: true, photos: [{ galleryUrl: 'https://img.example/a.jpg' }], heroIndex: 0 };
  const lookup = (id) => (id === 'row-1' ? listing : id === 'row-off' ? { ...listing, rowId: 'row-off', status: 'Active', isActive: false } : null);
  it('nothing linked', () => {
    assert.equal(resolveSellerListing({ client_role: 'Seller', stage: 'seller_lead' }, lookup), null);
    assert.equal(resolveSellerListing(null, lookup), null);
  });
  it('synced: address, price, status, photo and a suggestion', () => {
    const r = resolveSellerListing({ client_role: 'Seller', stage: 'seller_active', seller_listing_id: 'row-1' }, lookup);
    assert.equal(r.kind, 'synced');
    assert.equal(r.address, '412 Maple Street');
    assert.equal(r.cityLine, 'Northfield, ST');
    assert.equal(r.status, 'Pending');
    assert.equal(r.thumb, 'https://img.example/a.jpg');
    assert.equal(r.suggestion, 'seller_under_contract');
    assert.equal(r.offSite, false);
  });
  it('a listing that left the site shows no status and suggests nothing', () => {
    const r = resolveSellerListing({ client_role: 'Seller', stage: 'listing_prep', seller_listing_id: 'row-off' }, lookup);
    assert.equal(r.offSite, true);
    assert.equal(r.status, '');
    assert.equal(r.suggestion, null);
  });
  it('typed address and link', () => {
    const r = resolveSellerListing({ client_role: 'Seller', stage: 'listing_prep', seller_listing_address: '9 Elm Ct', seller_listing_url: 'https://example.com/9-elm' }, lookup);
    assert.equal(r.kind, 'custom');
    assert.equal(r.address, '9 Elm Ct');
    assert.equal(r.url, 'https://example.com/9-elm');
    assert.equal(r.suggestion, null);
  });
  it('a link that no longer resolves falls back to the typed address', () => {
    const r = resolveSellerListing({ client_role: 'Seller', stage: 'listing_prep', seller_listing_id: 'gone', seller_listing_address: '9 Elm Ct' }, lookup);
    assert.equal(r.kind, 'custom');
    assert.equal(r.address, '9 Elm Ct');
  });
  it('rejects unsafe links', () => {
    assert.equal(resolveSellerListing({ client_role: 'Seller', stage: 'listing_prep', seller_listing_address: '9 Elm Ct', seller_listing_url: 'javascript:alert(1)' }, lookup).url, '');
  });
});

describe('readSellerListingInput', () => {
  const listings = [{ id: 'L-9', address: '77 Oak Rd', url: 'https://example.com/77', photos: [{ galleryUrl: 'https://img.example/77.jpg' }] }];
  it('none clears all four columns', () => {
    assert.deepEqual(readSellerListingInput({ pick: '' }, listings), NO_SELLER_LISTING);
    assert.deepEqual(readSellerListingInput({}, listings), NO_SELLER_LISTING);
  });
  it('a synced row', () => {
    assert.deepEqual(readSellerListingInput({ pick: 'row:abc' }, listings), { ...NO_SELLER_LISTING, seller_listing_id: 'abc' });
  });
  it('a listing that is not a database row keeps address, link and photo', () => {
    const r = readSellerListingInput({ pick: 'src:L-9' }, listings);
    assert.equal(r.seller_listing_id, null);
    assert.equal(r.seller_listing_address, '77 Oak Rd');
    assert.equal(r.seller_listing_url, 'https://example.com/77');
    assert.equal(r.seller_listing_thumbnail_url, 'https://img.example/77.jpg');
  });
  it('custom needs an address and a sane link', () => {
    assert.throws(() => readSellerListingInput({ pick: 'custom', address: '  ' }), /Add the address/);
    assert.throws(() => readSellerListingInput({ pick: 'custom', address: '1 A St', url: 'ftp://x' }), /link looks off/);
    const r = readSellerListingInput({ pick: 'custom', address: ' 1 A St ', url: '' });
    assert.equal(r.seller_listing_address, '1 A St');
    assert.equal(r.seller_listing_url, null);
    assert.equal(readSellerListingInput({ pick: 'custom', address: '1 A St', url: 'https://example.com/a' }).seller_listing_url, 'https://example.com/a');
  });
  it('caps a very long address', () => {
    assert.equal(readSellerListingInput({ pick: 'custom', address: 'x'.repeat(500) }).seller_listing_address.length, 240);
  });
});

describe('listing picker', () => {
  const listings = [
    { rowId: 'row-1', id: 'L-1', address: '412 Maple Street', status: 'Active', isActive: true },
    { id: 'L-9', address: '77 Oak Rd' },
  ];
  it('selected value follows the client', () => {
    assert.equal(sellerListingPickValue({}, listings), '');
    assert.equal(sellerListingPickValue({ seller_listing_id: 'row-1' }, listings), 'row:row-1');
    assert.equal(sellerListingPickValue({ seller_listing_address: '77 Oak Rd' }, listings), 'src:L-9');
    assert.equal(sellerListingPickValue({ seller_listing_address: '5 Nowhere' }, listings), 'custom');
  });
  it('options: None, each listing, Another address; a linked off-site listing is added', () => {
    const html = sellerListingPickHtml({ seller_listing_id: 'row-off' }, listings, (id) => (id === 'row-off' ? { rowId: 'row-off', id: 'X', address: '3 Gone Ln', isActive: false } : null));
    assert.match(html, /value="">None yet/);
    assert.match(html, /value="row:row-1">412 Maple Street \u00B7 Active/);
    assert.match(html, /value="row:row-off" selected>3 Gone Ln \(off the site\)/);
    assert.match(html, /value="custom">Another address/);
  });
});

describe('Today with seller stages', () => {
  const mk = (stage) => ({ id: `c-${stage}`, full_name: 'Sam Seller', client_role: 'Seller', stage, check_in_interval_days: 7, last_contacted_at: null, created_at: '2026-11-02T15:00:00.000Z' });
  it('a brand-new seller lead lands in New leads', () => {
    const st = { clients: [mk('seller_lead')], key_dates: [], showings: [], contact_logs: [] };
    const b = buildTodayBuckets(st, '2026-11-03', st.clients);
    assert.equal(b.newLeads.length + b.overdue.length + b.dueToday.length, 1);
  });
});
