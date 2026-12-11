// First-touch attribution for the public entry pages and membership studio.
// Only campaign labels are collected; never include meditation prompts or account information.
const sources = new Set(['youtube', 'tiktok', 'pinterest', 'reddit', 'instagram', 'facebook', 'x', 'producthunt', 'stillness_sample', 'direct']);
const keys = ['source', 'medium', 'campaign', 'content'];
const storageKey = 'stillness-marketing-touch-v2';
const maxAge = 30 * 24 * 60 * 60 * 1000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sourceName(value) {
  if (typeof value !== 'string') return '';
  const lower = value.trim().toLowerCase();
  const source = lower === 'twitter' ? 'x' : lower === 'product_hunt' ? 'producthunt' : lower;
  return sources.has(source) ? source : '';
}

function label(value) {
  if (value == null) return '';
  if (typeof value !== 'string' || value.length > 200 || /[\u0000-\u001f\u007f]/.test(value)) return null;
  return value.trim();
}

function dimensions(value) {
  const source = sourceName(value?.source);
  if (!source) return null;
  const medium = label(value.medium), campaign = label(value.campaign), content = label(value.content);
  if ([medium, campaign, content].includes(null)) return null;
  return { source, medium, campaign, content };
}

export function normalizeMarketingTouch(value) {
  if (!value || typeof value.id !== 'string' || !uuidPattern.test(value.id)) return null;
  const tags = dimensions(value);
  return tags ? { id: value.id.toLowerCase(), ...tags } : null;
}

export function selectMarketingTouch(stored, query, fallback, now, newId) {
  const explicit = dimensions(query);
  const previous = normalizeMarketingTouch(stored);
  const valid = previous && Number.isFinite(stored.capturedAt) && stored.capturedAt <= now &&
    now - stored.capturedAt < maxAge ? { ...previous, capturedAt: stored.capturedAt, claimed: stored.claimed === true, fallback: stored.fallback === true } : null;
  if (valid) {
    if (!explicit) return valid;
    const same = keys.every(key => valid[key] === explicit[key]);
    if (same) return valid;
    // Keep the first real source until it is attributed; a default sample/direct label is provisional.
    if (!valid.claimed && !valid.fallback) return valid;
    // The internal sample CTA must not replace an already established external source.
    if (['direct', 'stillness_sample'].includes(explicit.source) && !valid.fallback) return valid;
  }
  const tags = explicit || dimensions(fallback);
  if (!tags) return null;
  const id = newId();
  const normalized = normalizeMarketingTouch({ id, ...tags });
  return normalized ? { ...normalized, capturedAt: now, claimed: false, fallback: !explicit || ['direct','stillness_sample'].includes(tags.source) } : null;
}

export function propagateMarketingTouch(href, base, touch) {
  if (!touch || touch.claimed || typeof href !== 'string' || !href || href.startsWith('#')) return href;
  let url, origin;
  try { url = new URL(href, base); origin = new URL(base).origin; } catch { return href; }
  if (url.origin !== origin || !(url.pathname === '/' || /^\/welcome(?:\.html)?\/?$/.test(url.pathname) ||
      /^\/meditations\/[a-z0-9-]+(?:\.html)?\/?$/i.test(url.pathname))) return href;
  for (const key of keys) {
    if (touch[key]) url.searchParams.set('utm_' + key, touch[key]);
    else url.searchParams.delete('utm_' + key);
  }
  return url.pathname + url.search + url.hash;
}

function readStored() {
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      const value = JSON.parse(window[name].getItem(storageKey) || 'null');
      if (value) return value;
    } catch {}
  }
  return null;
}

function writeStored(touch) {
  for (const name of ['localStorage', 'sessionStorage']) {
    try { window[name].setItem(storageKey, JSON.stringify(touch)); } catch {}
  }
}

export function markMarketingClaimed(touch) {
  const current = readStored();
  if (current?.id === touch?.id) writeStored({ ...current, claimed: true });
}

export function startMarketingTracking({ fallback = null, rewriteLinks = false } = {}) {
  const params = new URLSearchParams(location.search);
  // Auth callbacks may carry a code or error. Never include them in marketing payloads.
  const query = Object.fromEntries(keys.map(key => [key, params.get('utm_' + key)]));
  let touch;
  try { touch = selectMarketingTouch(readStored(), query, fallback, Date.now(), () => crypto.randomUUID()); }
  catch { return null; }
  if (!touch) return null;
  writeStored(touch);
  if (rewriteLinks) {
    for (const link of document.querySelectorAll('a[href]')) {
      const href = link.getAttribute('href');
      const updated = propagateMarketingTouch(href, location.href, touch);
      if (updated !== href) link.setAttribute('href', updated);
    }
  }
  if (touch.claimed) return null;
  // Idempotent server-side. Navigation or analytics failures must not block the product.
  void fetch('/api/account', {
    method: 'POST', credentials: 'same-origin', keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'campaign-landing', attribution: normalizeMarketingTouch(touch) })
  }).catch(() => {});
  return touch;
}
