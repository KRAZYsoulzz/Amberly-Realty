/**
 * Ask the listing-preview Netlify Function for a page's preview image.
 * Resolves to '' on any failure (offline, local dev without the function, blocked site, timeout).
 */
import { cleanHttpUrl, cleanImageUrl } from './liked.js';

export const PREVIEW_ENDPOINT = '/.netlify/functions/listing-preview';

export async function fetchListingPreview(link, { timeoutMs = 8000 } = {}) {
  const url = cleanHttpUrl(link);
  if (!url) return '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${PREVIEW_ENDPOINT}?url=${encodeURIComponent(url)}`, { signal: controller.signal });
    if (!res.ok) return '';
    const data = await res.json();
    return cleanImageUrl(data?.image);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}
