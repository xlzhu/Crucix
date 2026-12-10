// AIHOT URL role classification (Tasks A3-2, Plan §4.8).
// Independent policy: the shared sanitizeExternalUrl() allows any http(s) host and
// cannot express "https + aihot.news only", so AIHOT uses its own strict classifier.
//
// Roles:
//   self     — https, hostname === aihot.news
//   story    — self domain, pathname starts /stories/ OR /story/ (both observed)
//   external — https, any host, no userinfo
//   text     — everything else (not clickable): non-https, parse failure,
//              userinfo, javascript:/data:/blob:, protocol-relative //host.
//
// The raw URL is never embedded into HTML by this module; callers must still pass
// the returned value through escHtml(). A `text` role keeps the original string so
// the UI can show it as copyable text.

const AIHOT_HOST = 'aihot.news';

/** Classify a raw URL into one of four roles. Never throws. */
export function classifyAihotUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { role: 'text', url: raw ?? null, reason: 'empty' };
  const value = raw.trim();

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { role: 'text', url: value, reason: 'parse-error' };
  }

  // Protocol-relative //host/path parses as a relative reference only with a base;
  // new URL('//evil.com/x') throws above, but guard the literal form explicitly too.
  if (value.startsWith('//')) return { role: 'text', url: value, reason: 'protocol-relative' };

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'https:') return { role: 'text', url: value, reason: 'non-https' };

  // userinfo is a phishing vector even on an otherwise valid https URL.
  if (parsed.username || parsed.password) return { role: 'text', url: value, reason: 'userinfo' };

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === AIHOT_HOST) {
    const path = parsed.pathname;
    if (path.startsWith('/stories/') || path.startsWith('/story/')) {
      return { role: 'story', url: parsed.href, reason: 'aihot-story' };
    }
    return { role: 'self', url: parsed.href, reason: 'aihot-self' };
  }

  return { role: 'external', url: parsed.href, reason: 'external-https' };
}

/** True when a role is safe to render as an <a href>. */
export function isClickableAihotRole(role) {
  return role === 'self' || role === 'story' || role === 'external';
}
