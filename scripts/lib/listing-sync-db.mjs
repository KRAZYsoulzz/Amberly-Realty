/**
 * Supabase access for the listing sync, over plain REST (PostgREST + Storage) so it needs no dependencies.
 * Uses the SERVICE ROLE key, which must only ever come from the server environment and is never logged.
 * Every request targets the `crm` schema and the `crm-listing-photos` bucket only.
 */
export const PHOTO_BUCKET = 'crm-listing-photos';

export function createSupabaseDb({ url, serviceKey, fetchImpl = fetch }) {
  if (!url || !serviceKey) throw new Error('Supabase URL and service key are required');
  const base = String(url).replace(/\/+$/, '');

  const baseHeaders = (extra = {}) => ({
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Accept-Profile': 'crm',
    'Content-Profile': 'crm',
    ...extra,
  });

  async function rest(path, { method = 'GET', body, prefer, headers } = {}) {
    const res = await fetchImpl(`${base}/rest/v1/${path}`, {
      method,
      headers: baseHeaders({
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(prefer ? { Prefer: prefer } : {}),
        ...headers,
      }),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} failed: HTTP ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }

  return {
    publicUrl: (path) => `${base}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`,

    /** Agents that have a listing source configured. */
    async listAgents() {
      return rest('agent_profiles?select=owner_id,slug,listing_source_url&listing_source_url=not.is.null');
    },
    async getAgent(ownerId) {
      const rows = await rest(
        `agent_profiles?select=owner_id,slug,listing_source_url&owner_id=eq.${encodeURIComponent(ownerId)}&limit=1`,
      );
      return rows?.[0] || null;
    },
    async lastRun(ownerId) {
      const rows = await rest(
        `listing_sync_runs?select=id,status,started_at&owner_id=eq.${encodeURIComponent(ownerId)}&order=started_at.desc&limit=1`,
      );
      return rows?.[0] || null;
    },
    async startRun({ ownerId, sourceUrl }) {
      const rows = await rest('listing_sync_runs', {
        method: 'POST',
        prefer: 'return=representation',
        body: { owner_id: ownerId, source_url: sourceUrl, status: 'running' },
      });
      return rows[0].id;
    },
    async finishRun(runId, patch) {
      await rest(`listing_sync_runs?id=eq.${encodeURIComponent(runId)}`, {
        method: 'PATCH',
        body: { ...patch, finished_at: new Date().toISOString() },
      });
    },
    async recordFailedRun({ ownerId, sourceUrl, error }) {
      await rest('listing_sync_runs', {
        method: 'POST',
        body: {
          owner_id: ownerId,
          source_url: sourceUrl || null,
          status: 'failed',
          error: String(error).slice(0, 1000),
          finished_at: new Date().toISOString(),
        },
      });
    },
    async getExistingListings(ownerId) {
      return rest(
        `listings?select=source_listing_id,is_active,photos&owner_id=eq.${encodeURIComponent(ownerId)}`,
      );
    },
    async upsertListing(row) {
      await rest('listings?on_conflict=owner_id,source_listing_id', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: row,
      });
    },
    /** Marks active listings that are no longer on the source as inactive. Never deletes. Returns how many. */
    async deactivateMissing(ownerId, seenIds) {
      const list = seenIds.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',');
      const rows = await rest(
        `listings?owner_id=eq.${encodeURIComponent(ownerId)}&is_active=eq.true&source_listing_id=not.in.(${encodeURIComponent(list)})`,
        {
          method: 'PATCH',
          prefer: 'return=representation',
          body: { is_active: false, deactivated_at: new Date().toISOString() },
        },
      );
      return rows?.length || 0;
    },
    async uploadPhoto(path, buffer, contentType) {
      const encoded = path.split('/').map(encodeURIComponent).join('/');
      const res = await fetchImpl(`${base}/storage/v1/object/${PHOTO_BUCKET}/${encoded}`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
          'cache-control': 'max-age=31536000',
        },
        body: buffer,
      });
      if (!res.ok) throw new Error(`Storage upload failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      return `${base}/storage/v1/object/public/${PHOTO_BUCKET}/${path}`;
    },
  };
}
