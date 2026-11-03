/**
 * "Listings synced 3h ago" / "Listing sync failed" indicator. Self-contained: it brings its own tiny stylesheet and
 * never touches crm.css, the store, or the router, so any page can mount it:
 *
 *   import { mountSyncIndicator, createRunFetcher } from './sync-status.js';
 *   mountSyncIndicator(someElement, {
 *     fetchRuns: createRunFetcher({ supabaseUrl, anonKey, getToken: () => store.state.authUser?.access_token }),
 *   });
 *
 * `fetchRuns` resolves { latest, lastGood } (rows of crm.listing_sync_runs or null). The agent's own rows only: RLS decides.
 */

export const STALE_AFTER_MS = 13 * 60 * 60 * 1000; // the sync runs every 12h; one hour of slack
export const STALLED_AFTER_MS = 20 * 60 * 1000; // a run still "running" after this has died

export function formatAgo(thenMs, nowMs = Date.now()) {
  const diff = Math.max(0, nowMs - thenMs);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

const time = (iso) => {
  const ms = Date.parse(iso || '');
  return Number.isNaN(ms) ? null : ms;
};

/**
 * Pure: decide what to show. Returns { state, label, title } where state is one of
 * 'none' | 'running' | 'ok' | 'warn' | 'stale' | 'failed'.
 */
export function describeSyncStatus({ latest, lastGood } = {}, nowMs = Date.now()) {
  const goodAt = time(lastGood?.finished_at || lastGood?.started_at);
  const goodText = goodAt === null ? 'No successful sync yet.' : `Last good sync ${formatAgo(goodAt, nowMs)}.`;

  if (!latest) return { state: 'none', label: 'Listings not synced yet', title: 'The first sync runs within 12 hours.' };

  const startedAt = time(latest.started_at);
  if (latest.status === 'running') {
    if (startedAt !== null && nowMs - startedAt > STALLED_AFTER_MS) {
      return { state: 'failed', label: 'Listing sync failed', title: `The sync stopped before it finished. ${goodText}` };
    }
    return { state: 'running', label: 'Syncing listings\u2026', title: goodText };
  }
  if (latest.status === 'failed') {
    const why = latest.error ? ` ${String(latest.error).slice(0, 200)}` : '';
    return { state: 'failed', label: 'Listing sync failed', title: `${goodText}${why}`.trim() };
  }

  const at = time(latest.finished_at || latest.started_at);
  const ago = at === null ? '' : ` ${formatAgo(at, nowMs)}`;
  if (at !== null && nowMs - at > STALE_AFTER_MS) {
    return { state: 'stale', label: `Listings synced${ago}`, title: 'Listings are older than 12 hours. A sync should have run by now.' };
  }
  if (latest.status === 'partial') {
    return { state: 'warn', label: `Listings synced${ago}`, title: latest.error ? String(latest.error).slice(0, 200) : 'Some photos are still being copied.' };
  }
  return { state: 'ok', label: `Listings synced${ago}`, title: `${latest.upserted_count ?? 0} listings up to date.` };
}

/** Reads the signed-in agent's latest run and last good run over PostgREST (RLS limits it to their own rows). */
export function createRunFetcher({ supabaseUrl, anonKey, getToken, fetchImpl = fetch }) {
  const base = String(supabaseUrl || '').replace(/\/+$/, '');
  const get = async (query) => {
    const res = await fetchImpl(`${base}/rest/v1/listing_sync_runs?${query}`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${getToken?.() || anonKey}`,
        'Accept-Profile': 'crm',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    return rows[0] || null;
  };
  const cols = 'select=status,started_at,finished_at,error,upserted_count';
  return async () => {
    const [latest, lastGood] = await Promise.all([
      get(`${cols}&order=started_at.desc&limit=1`),
      get(`${cols}&status=in.(success,partial)&order=started_at.desc&limit=1`),
    ]);
    return { latest, lastGood };
  };
}

const STYLE_ID = 'sync-indicator-style';
const CSS = `
.sync-indicator{display:inline-flex;align-items:center;gap:6px;font:500 12px/1.2 var(--font-body,system-ui,sans-serif);color:var(--muted,#4a5d5b);padding:4px 10px;border-radius:999px;background:var(--surface,#f6f3ee);border:1px solid var(--line,#cfc8bb);max-width:100%;white-space:nowrap}
.sync-indicator::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--teal,#0f5e5c);flex:none}
.sync-indicator--none::before,.sync-indicator--running::before{background:var(--honey,#f0b13e)}
.sync-indicator--warn,.sync-indicator--stale{color:var(--honey-ink,#7a5200);background:var(--honey-tint,#f1dfae)}
.sync-indicator--warn::before,.sync-indicator--stale::before{background:var(--honey,#f0b13e)}
.sync-indicator--failed{color:var(--terra-ink,#8e3517);background:var(--terra-tint,#f1d9c9);border-color:var(--terra,#b04a28)}
.sync-indicator--failed::before{background:var(--terra,#b04a28)}
.sync-indicator--running::before{animation:sync-indicator-pulse 1.2s ease-in-out infinite}
@keyframes sync-indicator-pulse{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){.sync-indicator--running::before{animation:none}}
`;

function ensureStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}

/** Renders the indicator into `container` and keeps it fresh. Returns { refresh, destroy }. */
export function mountSyncIndicator(container, { fetchRuns, refreshMs = 5 * 60 * 1000, now = () => Date.now(), initial = null } = {}) {
  const doc = container.ownerDocument;
  ensureStyle(doc);
  const el = doc.createElement('span');
  el.setAttribute('role', 'status');
  el.setAttribute('data-sync-indicator', '');
  container.appendChild(el);

  const paint = (view) => {
    el.className = `sync-indicator sync-indicator--${view.state}`;
    el.textContent = view.label; // textContent only: server-provided text is never parsed as HTML
    el.title = view.title;
  };
  paint(initial ? describeSyncStatus(initial, now()) : { state: 'none', label: 'Checking listings\u2026', title: '' });

  let timer = null;
  let alive = true;
  async function refresh() {
    try {
      const runs = await fetchRuns();
      if (alive) paint(describeSyncStatus(runs, now()));
    } catch {
      if (alive) paint({ state: 'failed', label: 'Listing status unavailable', title: 'Could not load the sync status.' });
    }
  }
  refresh();
  if (refreshMs > 0) timer = setInterval(refresh, refreshMs);

  return {
    refresh,
    destroy() {
      alive = false;
      if (timer) clearInterval(timer);
      el.remove();
    },
  };
}