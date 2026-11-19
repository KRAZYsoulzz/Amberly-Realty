/**
 * Lightweight, zero-dependency Firebase Cloud Messaging (FCM HTTP v1) client.
 * Signs an OAuth2 service-account JWT with Node's built-in `node:crypto` and posts
 * Android notifications to `https://fcm.googleapis.com/v1/projects/<id>/messages:send`.
 */
import crypto from 'node:crypto';

const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

let cachedToken = { accessToken: '', expiresAt: 0, clientEmail: '' };

function base64Url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Parse a Firebase service account JSON string (plain JSON or base64-encoded JSON).
 * @param {string|object} raw
 * @returns {{ project_id: string, client_email: string, private_key: string }}
 */
export function parseServiceAccount(raw) {
  if (!raw) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_JSON');
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    const jsonText = trimmed.startsWith('{')
      ? trimmed
      : Buffer.from(trimmed, 'base64').toString('utf8');
    obj = JSON.parse(jsonText);
  }
  const project_id = String(obj?.project_id || '').trim();
  const client_email = String(obj?.client_email || '').trim();
  const private_key = String(obj?.private_key || '').replace(/\\n/g, '\n').trim();
  if (!project_id || !client_email || !private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must include project_id, client_email, and private_key');
  }
  return { project_id, client_email, private_key };
}

/** Build a signed RS256 JWT assertion for Google OAuth2. */
export function buildServiceAccountJwt(sa, nowSec = Math.floor(Date.now() / 1000)) {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      sub: sa.client_email,
      aud: OAUTH_TOKEN_URL,
      scope: FCM_SCOPE,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const sig = base64Url(signer.sign(sa.private_key));
  return `${signingInput}.${sig}`;
}

/** Exchange a service-account JWT for an FCM OAuth2 access token (cached ~55m). */
export async function getFcmAccessToken(sa, { fetchImpl = fetch, nowMs = Date.now() } = {}) {
  if (
    cachedToken.accessToken &&
    cachedToken.clientEmail === sa.client_email &&
    cachedToken.expiresAt - 300000 > nowMs
  ) {
    return cachedToken.accessToken;
  }

  const assertion = buildServiceAccountJwt(sa, Math.floor(nowMs / 1000));
  const res = await fetchImpl(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error(`FCM OAuth token exchange failed (HTTP ${res.status})`);
  }
  const json = await res.json();
  if (!json?.access_token) throw new Error('FCM OAuth response missing access_token');
  cachedToken = {
    accessToken: json.access_token,
    expiresAt: nowMs + Number(json.expires_in || 3600) * 1000,
    clientEmail: sa.client_email,
  };
  return cachedToken.accessToken;
}

/** Reset token cache (for unit tests). */
export function resetFcmTokenCache() {
  cachedToken = { accessToken: '', expiresAt: 0, clientEmail: '' };
}

/**
 * Send one Android push notification via FCM HTTP v1 API.
 * Never logs or returns secrets. Flags UNREGISTERED tokens so callers can deactivate them.
 */
export async function sendFcmMessage({
  serviceAccount,
  token,
  title,
  body,
  channelId = 'homeward_followups',
  data = {},
  fetchImpl = fetch,
}) {
  const sa = parseServiceAccount(serviceAccount);
  const accessToken = await getFcmAccessToken(sa, { fetchImpl });

  const stringData = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v !== undefined && v !== null) stringData[String(k)] = String(v);
  }

  const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token,
        notification: {
          title: String(title || 'Homeward'),
          body: String(body || ''),
        },
        android: {
          priority: 'HIGH',
          notification: {
            channel_id: channelId,
            color: '#0F5E5C',
            icon: 'ic_stat_homeward',
          },
        },
        data: stringData,
      },
    }),
  });

  if (res.ok) {
    const okJson = await res.json().catch(() => ({}));
    return { ok: true, messageId: okJson?.name || null, unregistered: false };
  }

  const errJson = await res.json().catch(() => ({}));
  const fcmCode =
    errJson?.error?.details?.find?.((d) => d?.errorCode)?.errorCode ||
    errJson?.error?.status ||
    `HTTP_${res.status}`;
  const unregistered = fcmCode === 'UNREGISTERED' || res.status === 404;
  return {
    ok: false,
    unregistered,
    error: String(errJson?.error?.message || fcmCode),
  };
}
