// Pure display projection (Tasks A4 / R8-02 / R9, D12=甲).
// buildAihotDisplay(view, now) derives a display-only copy from the internal
// V2.aihot view. It NEVER mutates the input (no in-place currentData.aihot write),
// never touches the scheduler cache, and never advances revision.
//
// The server attaches the returned view via a SHALLOW OUTER COPY:
//   { ...payload, aihot: buildAihotDisplay(payload.aihot, Date.now()) }
// because broadcast({type:'update', data: currentData}) passes currentData itself.

/**
 * @param view  V2.aihot object (internal contract) or null/undefined.
 * @param now   current time in ms.
 * @returns a new display view, or null when AIHOT is absent/disabled.
 */
export function buildAihotDisplay(view, now = Date.now()) {
  if (!view || typeof view !== 'object' || view.enabled === false) return null;

  const endpoints = {};
  for (const kind of ['items', 'hot']) {
    const ep = view.endpoints?.[kind];
    if (!ep || typeof ep !== 'object') {
      endpoints[kind] = { status: 'unavailable', visible: false, stale: false, expiresAt: null, entries: [] };
      continue;
    }
    const expiresAt = ep.expiresAt ?? null;
    // Absolute-deadline authority: no expiresAt => no valid cache => never display body.
    const hasDeadline = typeof expiresAt === 'string' && !Number.isNaN(Date.parse(expiresAt));
    const expired = hasDeadline ? now >= Date.parse(expiresAt) : true;
    // No valid deadline means no verified cache: treat as stale regardless of the
    // internal stale flag (a cold-start 304 / no-cache must never show a body).
    const stale = hasDeadline ? expired : true;
    // A valid 200 empty list is NOT expired: keep visible=true so the UI renders an
    // empty state instead of mislabelling it as "data expired".
    const visible = hasDeadline && !expired;

    endpoints[kind] = {
      status: ep.status ?? 'unavailable',
      httpStatus: ep.httpStatus ?? null,
      lastVerifiedAt: ep.lastVerifiedAt ?? null,
      contentChangedAt: ep.contentChangedAt ?? null,
      expiresAt,
      stale,
      visible,
      error: ep.error ?? null,
      retryAfterMs: ep.retryAfterMs ?? null,
      notice: ep.notice ?? null,
      schemaVersion: ep.schemaVersion ?? null,
      page: ep.page ?? null,
      attribution: ep.attribution ?? null,
      hotTotal: ep.hotTotal ?? null,
      entries: visible && Array.isArray(ep.entries) ? ep.entries.map(e => ({ ...e })) : [],
    };
  }

  const eps = Object.values(endpoints);
  const isGood = ep => ['ok', 'unchanged', 'throttled'].includes(ep.status) && !ep.stale;
  const hasCached = ep => ep.expiresAt != null;
  let overall;
  if (eps.every(isGood)) overall = 'ok';
  else if (eps.some(isGood)) overall = 'partial';
  else if (eps.some(ep => hasCached(ep) && ep.stale)) overall = 'stale';
  else overall = 'unavailable';

  return {
    enabled: true,
    contractVersion: view.contractVersion ?? 1,
    overall,
    maxStaleMs: view.maxStaleMs ?? 180 * 60_000,
    endpoints,
    budget: view.budget ? { ...view.budget } : undefined,
  };
}

/**
 * Attach a display view to a payload WITHOUT mutating the payload or currentData.
 * Returns a new object; when AIHOT is absent, returns the original payload unchanged.
 */
export function withDisplayView(payload, now = Date.now()) {
  if (!payload || typeof payload !== 'object' || !payload.aihot) return payload;
  return { ...payload, aihot: buildAihotDisplay(payload.aihot, now) };
}
