/**
 * Client photos. Pure helpers plus a tiny in-memory registry (no storage side effects).
 *  - Local mode: the photo lives on the client as `avatar_data_url`.
 *  - Cloud mode: the photo lives in the private `crm-avatars` bucket and is shown through signed URLs.
 */

export const AVATAR_BUCKET = 'crm-avatars';
export const AVATAR_SIZE = 256;

const signedUrls = new Map();
let cloudAvailable = null; // null = unknown, true = column + bucket usable, false = not set up yet

export function setSignedAvatarUrls(map) {
  signedUrls.clear();
  for (const [id, url] of map) signedUrls.set(id, url);
}
export function setAvatarCloudAvailable(value) {
  cloudAvailable = value;
}
export function getAvatarCloudAvailable() {
  return cloudAvailable;
}

/** The image to show for a client, or '' to use initials. */
export function avatarSrc(client) {
  if (!client) return '';
  return client.avatar_data_url || signedUrls.get(client.id) || '';
}

export function hasAvatar(client) {
  return Boolean(client?.avatar_data_url || client?.avatar_path);
}

/** Path inside the bucket: `{owner_id}/{client_id}.webp` (owner folder is what the storage policy checks). */
export function avatarPath(ownerId, clientId) {
  return `${ownerId}/${clientId}.webp`;
}

/**
 * Draw the chosen part of an image into a 256px circle and return a webp blob.
 * @param {CanvasImageSource & {naturalWidth?: number, naturalHeight?: number}} img
 * @param {{zoom?: number, offsetX?: number, offsetY?: number}} crop zoom >= 1; offsets in -1..1 (share of the free space)
 */
export function renderAvatarCanvas(img, { zoom = 1, offsetX = 0, offsetY = 0 } = {}, size = AVATAR_SIZE) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const side = Math.min(w, h) / Math.max(1, zoom);
  const maxX = (w - side) / 2;
  const maxY = (h - side) / 2;
  const sx = w / 2 - side / 2 + Math.max(-1, Math.min(1, offsetX)) * maxX;
  const sy = h / 2 - side / 2 + Math.max(-1, Math.min(1, offsetY)) * maxY;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx2d = canvas.getContext('2d');
  ctx2d.clearRect(0, 0, size, size);
  ctx2d.save();
  ctx2d.beginPath();
  ctx2d.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx2d.closePath();
  ctx2d.clip();
  ctx2d.imageSmoothingQuality = 'high';
  ctx2d.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  ctx2d.restore();
  return canvas;
}

export function canvasToWebp(canvas, quality = 0.86) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Couldn't prepare that photo."))),
      'image/webp',
      quality,
    );
  });
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error("Couldn't read that photo."));
    reader.readAsDataURL(blob);
  });
}

export function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ img, release: () => URL.revokeObjectURL(url) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a photo we can use."));
    };
    img.src = url;
  });
}
