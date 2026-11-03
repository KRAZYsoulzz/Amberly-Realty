/**
 * listing-preview: returns the preview image (og:image / twitter:image) of a public web page.
 * GET /.netlify/functions/listing-preview?url=https://example.com/listing
 * -> { "image": "https://..." } or { "image": null }
 *
 * Safety: http(s) only, no credentials in the URL, private / loopback / link-local addresses are
 * blocked (checked on every redirect), 6 s timeout, 512 KB read limit, up to 3 redirects.
 */
import { lookup } from 'node:dns/promises';
import net from 'node:net';

const TIMEOUT_MS = 6000;
const MAX_BYTES = 512 * 1024;
const MAX_REDIRECTS = 3;

/** True for loopback, private, link-local, CGNAT, multicast and unspecified addresses. */
export function isBlockedAddress(address) {
  const kind = net.isIP(address);
  if (kind === 4) {
    const [a, b] = address.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  if (kind === 6) {
    const lower = address.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedAddress(mapped[1]);
    return /^(fc|fd|fe[89ab]|ff)/.test(lower);
  }
  return true;
}

/** Parse and vet a URL string. Returns a URL or null. */
export function parsePublicUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || ''));
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (net.isIP(host.replace(/^\[|\]$/g, '')) && isBlockedAddress(host.replace(/^\[|\]$/g, ''))) return null;
  return url;
}

async function assertPublicHost(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw new Error('blocked');
    return;
  }
  const records = await lookup(host, { all: true });
  if (!records.length || records.some((r) => isBlockedAddress(r.address))) throw new Error('blocked');
}

function metaContent(html, names) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  for (const name of names) {
    for (const tag of tags) {
      const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
      if (!key || key[1].toLowerCase() !== name) continue;
      const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const value = (content?.[1] ?? content?.[2] ?? '').trim();
      if (value) return value.replace(/&amp;/g, '&');
    }
  }
  return '';
}

/** Pull the preview image out of page HTML; resolves relative URLs against `baseUrl`. */
export function extractImage(html, baseUrl) {
  const raw = metaContent(html, ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']);
  if (!raw) return null;
  try {
    const abs = new URL(raw, baseUrl);
    if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return null;
    return abs.toString().slice(0, 500);
  } catch {
    return null;
  }
}

async function readLimited(res) {
  const reader = res.body?.getReader?.();
  if (!reader) return (await res.text()).slice(0, MAX_BYTES);
  const decoder = new TextDecoder();
  let total = 0;
  let out = '';
  while (total < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    out += decoder.decode(value, { stream: true });
    if (/<\/head>/i.test(out)) break;
  }
  try { await reader.cancel(); } catch { /* ignore */ }
  return out.slice(0, MAX_BYTES);
}

export async function fetchPreview(rawUrl, fetchImpl = fetch) {
  let url = parsePublicUrl(rawUrl);
  if (!url) return { status: 400, body: { image: null, error: 'bad_url' } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      await assertPublicHost(url);
      const res = await fetchImpl(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; AmberlyPreview/1.0)', accept: 'text/html,application/xhtml+xml' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = parsePublicUrl(new URL(res.headers.get('location'), url).toString());
        if (!next) return { status: 200, body: { image: null } };
        url = next;
        continue;
      }
      if (!res.ok) return { status: 200, body: { image: null } };
      const type = res.headers.get('content-type') || '';
      if (type && !/html|xml/i.test(type)) return { status: 200, body: { image: null } };
      const html = await readLimited(res);
      return { status: 200, body: { image: extractImage(html, url) } };
    }
    return { status: 200, body: { image: null } };
  } catch {
    return { status: 200, body: { image: null } };
  } finally {
    clearTimeout(timer);
  }
}

export default async (req) => {
  const target = new URL(req.url).searchParams.get('url');
  const { status, body } = await fetchPreview(target);
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600' },
  });
};
