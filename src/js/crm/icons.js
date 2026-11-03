/**
 * Custom 3D cartoon icon set (src/assets/crm/icons/i-*.webp) and art (src/assets/crm/art/*.webp).
 * Icons are decorative: the visible text label is the accessible name.
 */

const iconModules = import.meta.glob('../../assets/crm/icons/i-*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});
const artModules = import.meta.glob('../../assets/crm/art/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

const ICON_URLS = {};
for (const [path, url] of Object.entries(iconModules)) {
  const name = path.split('/').pop().replace(/^i-/, '').replace(/\.webp$/, '');
  ICON_URLS[name] = url;
}
const ART_URLS = {};
for (const [path, url] of Object.entries(artModules)) {
  ART_URLS[path.split('/').pop().replace(/\.webp$/, '')] = url;
}

/**
 * @param {string} name icon name, e.g. "today"
 * @param {number} [size] pixel size
 * @returns {string} an <img> tag (empty string if the icon does not exist)
 */
export function icon(name, size = 24) {
  const url = ICON_URLS[name];
  if (!url) return '';
  return `<img class="crm-icon" src="${url}" alt="" aria-hidden="true" width="${size}" height="${size}" decoding="async">`;
}

/**
 * @param {string} name art name: hero-house, empty-today, empty-pipeline, empty-archive, empty-liked
 * @param {number} [height]
 * @returns {string}
 */
export function art(name, height = 120) {
  const url = ART_URLS[name];
  if (!url) return '';
  return `<img class="crm-art crm-art-${name}" src="${url}" alt="" aria-hidden="true" height="${height}" decoding="async">`;
}

export const ICON_NAMES = Object.keys(ICON_URLS);
