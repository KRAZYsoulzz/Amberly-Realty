/**
 * SSRF-safe fetching for the listing sync. The source URL comes from an agent's profile and the photo URLs come
 * from a third-party page, so neither is trusted: https only, no credentials in the URL, private / loopback /
 * link-local addresses are refused on every hop (redirects are followed by hand), size and time are capped.
 * (A DNS answer can still change between our lookup and the connect; accepted risk, noted in docs.)
 */
import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { isBlockedAddress, parsePublicUrl } from '../../netlify/functions/listing-preview.mjs';

export const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cache-Control': 'no-cache',
};

/** Returns a vetted https URL or null. */
export function parseSourceUrl(raw) {
  const url = parsePublicUrl(raw);
  if (!url || url.protocol !== 'https:') return null;
  return url;
}

async function defaultAssertPublicHost(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (isBlockedAddress(host)) throw new Error('blocked address');
    return;
  }
  const records = await lookup(host, { all: true });
  if (!records.length || records.some((r) => isBlockedAddress(r.address))) throw new Error('blocked address');
}

async function readCapped(res, maxBytes) {
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new Error(`response too large (${declared} bytes)`);
  const reader = res.body?.getReader?.();
  if (!reader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('response too large');
    return buf;
  }
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Error('response too large');
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

/**
 * Fetch a public https URL. Returns { buffer, contentType, url } or throws.
 * Options: fetchImpl, assertHost (test hook), maxBytes, timeoutMs, maxRedirects, allowedTypes (RegExp), headers.
 */
export async function safeFetch(rawUrl, opts = {}) {
  const {
    fetchImpl = fetch,
    assertHost = defaultAssertPublicHost,
    maxBytes = 3 * 1024 * 1024,
    timeoutMs = 10000,
    maxRedirects = 4,
    allowedTypes = null,
    headers = BROWSER_HEADERS,
  } = opts;

  let url = parseSourceUrl(rawUrl);
  if (!url) throw new Error('refused: URL must be a public https address');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      await assertHost(url);
      const res = await fetchImpl(url.toString(), { redirect: 'manual', signal: controller.signal, headers });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = parseSourceUrl(new URL(res.headers.get('location'), url).toString());
        if (!next) throw new Error('refused: redirect to a non-public or non-https address');
        url = next;
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.origin}${url.pathname}`);
      const contentType = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (allowedTypes && !allowedTypes.test(contentType)) throw new Error(`unexpected content-type "${contentType}"`);
      const buffer = await readCapped(res, maxBytes);
      return { buffer, contentType, url: url.toString() };
    }
    throw new Error('too many redirects');
  } finally {
    clearTimeout(timer);
  }
}

/** safeFetch with a small retry for transient failures. Refusals are never retried. */
export async function safeFetchWithRetry(rawUrl, opts = {}, retries = 2) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await safeFetch(rawUrl, opts);
    } catch (err) {
      if (attempt >= retries || /^refused|blocked address|too large/.test(err.message)) throw err;
      await new Promise((r) => setTimeout(r, (opts.retryDelayMs ?? 400) * (attempt + 1)));
    }
  }
}

export async function safeFetchText(rawUrl, opts = {}) {
  const res = await safeFetchWithRetry(
    rawUrl,
    { maxBytes: 3 * 1024 * 1024, allowedTypes: /^(text\/|application\/xhtml)/, ...opts },
    opts.retries ?? 2,
  );
  return { text: res.buffer.toString('utf8'), url: res.url };
}
