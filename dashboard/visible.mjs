// Visible-set selector — the single source of truth for "what the user actually sees".
//
// The dashboard renders only a slice of each collection:
//   - news ticker : D.newsFeed.slice(0, 20)            (jarvis.html)
//   - OSINT panel : [...urgent, ...topPosts] sorted by date, slice(0, 15), then D.who.slice(0, 4)
// Translating the full collections would double the work for text nobody ever reads,
// so the translator needs the same selection. Keeping it here means the server-side
// selection and the browser-side render can be diffed against one list.
//
// Entries are *references* to the objects that live in the payload, so writing
// `textZh` onto them is what the browser sees after the next `translations` event.

export const VISIBLE_LIMITS = {
  ticker: 20,
  osint: 15,
  who: 4,
};

export const KINDS = {
  news: { list: 'newsFeed', field: 'headline', target: 'headlineZh' },
  tgU: { list: 'tg.urgent', field: 'text', target: 'textZh' },
  tgT: { list: 'tg.topPosts', field: 'text', target: 'textZh' },
  who: { list: 'who', field: 'title', target: 'titleZh' },
};

export function makeId(kind, index) {
  return `${kind}:${index}`;
}

export function parseId(id) {
  const m = /^(news|tgU|tgT|who):(\d+)$/.exec(String(id || ''));
  if (!m) return null;
  return { kind: m[1], index: Number(m[2]) };
}

function fullTextOf(item, field) {
  // Full text was kept at synthesis time; fall back to the display value so that
  // data produced before the full-text fields existed still translates.
  const full = item?.[`${field}Full`];
  return typeof full === 'string' && full.length > 0 ? full : (item?.[field] || '');
}

function entry(kind, index, item) {
  const spec = KINDS[kind];
  return {
    id: makeId(kind, index),
    kind,
    index,
    target: spec.target,
    text: fullTextOf(item, spec.field),
    ref: item,
  };
}

// Mirrors jarvis.html's osint panel merge: concat, sort by date desc, then slice.
// Array.prototype.sort is stable, so ties keep urgent-before-top order as in the browser.
export function orderOsint(tg) {
  const urgent = Array.isArray(tg?.urgent) ? tg.urgent : [];
  const top = Array.isArray(tg?.topPosts) ? tg.topPosts : [];
  const merged = [
    ...urgent.map((item, index) => ({ kind: 'tgU', index, item })),
    ...top.map((item, index) => ({ kind: 'tgT', index, item })),
  ];
  merged.sort((a, b) => new Date(b.item?.date || 0) - new Date(a.item?.date || 0));
  return merged;
}

/**
 * Collect the items the dashboard actually displays, in render order.
 * @param {object} data synthesized dashboard payload
 * @param {{ticker?:number, osint?:number, who?:number, maxItems?:number}} [limits]
 * @returns {Array<{id:string,kind:string,index:number,target:string,text:string,ref:object}>}
 */
export function visibleItems(data, limits = {}) {
  const ticker = limits.ticker ?? VISIBLE_LIMITS.ticker;
  const osint = limits.osint ?? VISIBLE_LIMITS.osint;
  const whoLimit = limits.who ?? VISIBLE_LIMITS.who;
  const maxItems = limits.maxItems ?? Infinity;

  const feed = Array.isArray(data?.newsFeed) ? data.newsFeed : [];
  const who = Array.isArray(data?.who) ? data.who : [];

  const items = [];
  const seen = new Set();

  const push = (item) => {
    if (!item || !item.text) return;
    if (!item.text.trim()) return;
    if (seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };

  feed.slice(0, ticker).forEach((item, index) => push(entry('news', index, item)));
  orderOsint(data?.tg).slice(0, osint).forEach(({ kind, index, item }) => push(entry(kind, index, item)));
  who.slice(0, whoLimit).forEach((item, index) => push(entry('who', index, item)));

  return items.slice(0, maxItems);
}

/**
 * Resolve `kind`/`index` back to the live object in the payload.
 * Used by the browser patch path and by tests.
 */
export function resolveItem(data, kind, index) {
  switch (kind) {
    case 'news': return data?.newsFeed?.[index] || null;
    case 'tgU': return data?.tg?.urgent?.[index] || null;
    case 'tgT': return data?.tg?.topPosts?.[index] || null;
    case 'who': return data?.who?.[index] || null;
    default: return null;
  }
}
