/**
 * Seller listing link: pure helpers (no DOM, no storage, no bundled data) so they are easy to test under plain Node.
 * A seller client can point at one of the agent's synced listings (crm.listings, by row id) or at a typed address
 * and link. A synced status (Active / Pending / Sold) can suggest the matching seller stage; the agent confirms.
 */
import { cleanHttpUrl, cleanImageUrl } from './liked.js';
import { escapeHtml, SELLER_STAGES, STAGE_MAP, roleKind, stageMenuLabel, stagesForRole } from './models.js';

const MAX_ADDRESS = 240;

/**
 * Map the source's listing status wording to a seller stage key (or null when it says nothing useful).
 * @param {unknown} status
 * @returns {string|null}
 */
export function statusToSellerStage(status) {
  const s = String(status ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^(sold|closed)$/.test(s)) return 'seller_closed';
  if (/(pending|under contract|contingent|option|accepted)/.test(s)) return 'seller_under_contract';
  if (/^(active|coming soon|new|back on market|for sale)$/.test(s)) return 'seller_active';
  return null;
}

/** Badge tone for a listing status. */
export function statusTone(status) {
  const stage = statusToSellerStage(status);
  if (stage === 'seller_closed') return 'teal-solid';
  if (stage === 'seller_under_contract') return 'honey';
  if (stage === 'seller_active') return 'teal';
  return 'neutral';
}

/**
 * The seller stage a listing status points at, only when it is AHEAD of where the client is now
 * (a status never suggests moving a seller backwards). Needs a seller stage and a seller/both role.
 * @param {object} client
 * @param {unknown} status
 * @returns {string|null}
 */
export function suggestSellerStage(client, status) {
  if (!client || roleKind(client.client_role) === 'buyer') return null;
  const current = SELLER_STAGES.findIndex((s) => s.key === client.stage);
  if (current < 0) return null;
  const target = statusToSellerStage(status);
  if (!target) return null;
  const next = SELLER_STAGES.findIndex((s) => s.key === target);
  return next > current ? target : null;
}

/** Hero photo of a mapped listing ('' when none). */
function heroOf(listing) {
  return cleanImageUrl(listing?.photos?.[listing?.heroIndex || 0]?.galleryUrl || listing?.photos?.[0]?.galleryUrl);
}

/**
 * What to show for a client's listing link.
 * @param {object} client
 * @param {(rowId: string) => (object|null)} lookup finds a mapped synced listing by its crm.listings row id
 * @returns {null | {kind: 'synced'|'custom', address: string, cityLine: string, price: string, status: string,
 *   offSite: boolean, thumb: string, url: string, listing: object|null, suggestion: string|null}}
 */
export function resolveSellerListing(client, lookup = () => null) {
  if (!client) return null;
  const id = String(client.seller_listing_id ?? '').trim();
  const address = String(client.seller_listing_address ?? '').trim();
  const url = cleanHttpUrl(client.seller_listing_url);

  if (id) {
    const listing = lookup(id);
    if (listing) {
      const offSite = listing.isActive === false;
      const status = offSite ? '' : String(listing.status || '').trim();
      return {
        kind: 'synced',
        address: listing.address,
        cityLine: [listing.city, listing.state].filter(Boolean).join(', '),
        price: listing.priceFormatted || '',
        status,
        offSite,
        thumb: heroOf(listing),
        url: '',
        listing,
        suggestion: offSite ? null : suggestSellerStage(client, status),
      };
    }
  }
  if (!address && !url) return null;
  return {
    kind: 'custom',
    address: address || url,
    cityLine: '',
    price: '',
    status: '',
    offSite: false,
    thumb: cleanImageUrl(client.seller_listing_thumbnail_url),
    url,
    listing: null,
    suggestion: null,
  };
}

/** The client columns for "no listing". */
export const NO_SELLER_LISTING = Object.freeze({
  seller_listing_id: null,
  seller_listing_address: null,
  seller_listing_url: null,
  seller_listing_thumbnail_url: null,
});

/**
 * Turn the form fields into client columns. Throws a short Error on bad input.
 *   pick: '' (none) | 'row:<crm.listings id>' | 'src:<source listing id>' | 'custom'
 * @param {{pick?: string, address?: string, url?: string}} fields
 * @param {object[]} listings the agent's mapped listings (getListings())
 */
export function readSellerListingInput(fields = {}, listings = []) {
  const pick = String(fields.pick ?? '').trim();
  if (!pick) return { ...NO_SELLER_LISTING };

  if (pick.startsWith('row:')) {
    const rowId = pick.slice(4);
    if (!rowId) return { ...NO_SELLER_LISTING };
    return { ...NO_SELLER_LISTING, seller_listing_id: rowId };
  }

  if (pick.startsWith('src:')) {
    // A listing that is not a database row (bundled or demo): keep its address, link and photo as typed values.
    const sourceId = pick.slice(4);
    const l = listings.find((x) => String(x.id) === sourceId);
    if (!l) return { ...NO_SELLER_LISTING };
    return {
      ...NO_SELLER_LISTING,
      seller_listing_address: String(l.address || '').trim().slice(0, MAX_ADDRESS) || null,
      seller_listing_url: cleanHttpUrl(l.url || l.c21Url) || null,
      seller_listing_thumbnail_url: heroOf(l) || null,
    };
  }

  const address = String(fields.address ?? '').trim().slice(0, MAX_ADDRESS);
  if (!address) throw new Error('Add the address.');
  const rawUrl = String(fields.url ?? '').trim();
  const url = cleanHttpUrl(rawUrl);
  if (rawUrl && !url) throw new Error('That link looks off.');
  return { ...NO_SELLER_LISTING, seller_listing_address: address, seller_listing_url: url || null };
}

/** What the form's listing picker should show for a client. */
export function sellerListingPickValue(client, listings = []) {
  if (!client) return '';
  if (client.seller_listing_id) return `row:${client.seller_listing_id}`;
  if (client.seller_listing_address || client.seller_listing_url) {
    const match = listings.find((l) => !l.rowId && String(l.address || '').trim() === String(client.seller_listing_address || '').trim());
    return match ? `src:${match.id}` : 'custom';
  }
  return '';
}

/**
 * <option>s for the client form's Stage select: the role's stages, seller ones tagged "Seller:" when both are listed.
 * Keeps `selected` in the list even if it is outside the role's set (old data) so nothing silently changes.
 */
export function stageOptionsHtmlForRole(role, selected) {
  const stages = [...stagesForRole(role)];
  const extra = STAGE_MAP[selected];
  if (extra && extra.key !== 'lost_archived' && !stages.includes(extra)) stages.push(extra);
  const both = new Set(stages.map((s) => s.pipeline)).size > 1;
  return stages
    .map((s) => `<option value="${escapeHtml(s.key)}"${s.key === selected ? ' selected' : ''}>${escapeHtml(stageMenuLabel(s.key, both))}</option>`)
    .join('');
}

/** <option>s for the "Their listing" picker. */
export function sellerListingPickHtml(client, listings, lookup = () => null) {
  const current = sellerListingPickValue(client, listings);
  const rows = [...listings];
  const linkedId = client?.seller_listing_id;
  if (linkedId && !rows.some((l) => l.rowId === linkedId)) {
    const l = lookup(linkedId);
    if (l) rows.push(l);
  }
  const opts = rows.map((l) => {
    const value = l.rowId ? `row:${l.rowId}` : `src:${l.id}`;
    const label = `${l.address}${l.status ? ` \u00B7 ${l.status}` : ''}${l.isActive === false ? ' (off the site)' : ''}`;
    return `<option value="${escapeHtml(value)}"${value === current ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  });
  return [
    `<option value=""${current === '' ? ' selected' : ''}>None yet</option>`,
    ...opts,
    `<option value="custom"${current === 'custom' ? ' selected' : ''}>Another address</option>`,
  ].join('');
}
