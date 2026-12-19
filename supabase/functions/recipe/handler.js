// Server-Funktion: lädt eine Rezeptseite und gibt nur die Zutatenliste zurück.
// Läuft auf Supabase (Deno). Gibt bewusst kein HTML zurück, damit die Funktion
// nicht als allgemeiner Proxy für beliebige Seiten missbraucht werden kann.

import { extractRecipe } from './extract.js';

const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

/** Erlaubt nur öffentliche http(s)-Adressen, keine internen Netze. */
export function isAllowedUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== '80' && u.port !== '443') return false;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.')) return false; // "localhost", interne Kurznamen
  if (/\.(?:local|localhost|internal|intranet|lan|home|corp|arpa)$/.test(host)) return false;
  if (host.startsWith('[') || host.includes(':')) return false; // IPv6-Adressen direkt: nicht nötig für Rezeptseiten
  const ip = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ip) {
    const [a, b] = [+ip[1], +ip[2]];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  if (/^\d+$/.test(host) || /^0x/i.test(host)) return false; // Zahlen-Schreibweisen von IPs
  return true;
}

async function readLimited(res) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size > MAX_BYTES ? chunks.reduce((n, c) => n + c.length, 0) : size);
  let off = 0;
  for (const c of chunks) {
    all.set(c, off);
    off += c.length;
  }
  const type = res.headers.get('content-type') || '';
  const charset = (type.match(/charset=([\w-]+)/i) || [])[1] || 'utf-8';
  try {
    return new TextDecoder(charset).decode(all);
  } catch {
    return new TextDecoder('utf-8').decode(all);
  }
}

/** Lädt eine Seite, folgt Weiterleitungen und prüft jede Zieladresse erneut. */
async function fetchPage(url, fetchImpl) {
  let current = url;
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    if (!isAllowedUrl(current)) throw Object.assign(new Error('Adresse nicht erlaubt'), { status: 400 });
    const res = await fetchImpl(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; Einkaufsliste-Rezeptimport/1.0)',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'de-CH,de;q=0.9,en;q=0.5',
      },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      current = new URL(res.headers.get('location'), current).toString();
      continue;
    }
    if (!res.ok) throw Object.assign(new Error(`Seite antwortet mit Fehler ${res.status}`), { status: 502 });
    return readLimited(res);
  }
  throw Object.assign(new Error('Zu viele Weiterleitungen'), { status: 502 });
}

/**
 * Prüft bei Supabase Auth, ob die Anfrage von einer angemeldeten Person kommt (auch anonym angemeldet).
 * Funktioniert mit alten (JWT-Secret) und neuen Schlüsseln, deshalb kann "Verify JWT" im Dashboard aus sein.
 */
async function isSignedIn(req, fetchImpl, opts) {
  const auth = req.headers.get('authorization') || '';
  const apikey = req.headers.get('apikey') || opts.apiKey || '';
  if (!/^Bearer\s+\S+/i.test(auth) || !apikey) return false;
  try {
    const res = await fetchImpl(opts.authUrl, { headers: { Authorization: auth, apikey }, signal: AbortSignal.timeout(5000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * opts.authUrl: Adresse von Supabase Auth (…/auth/v1/user). Ist sie gesetzt, werden nur angemeldete Anfragen bedient.
 * opts.apiKey:  Ersatz-Schlüssel, falls die Anfrage keinen "apikey"-Header mitschickt.
 */
export async function handle(req, fetchImpl = fetch, opts = {}) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405);
  if (opts.authUrl && !(await isSignedIn(req, fetchImpl, opts))) {
    return json({ error: 'Nicht angemeldet. Bitte die App neu laden.' }, 401);
  }

  let url;
  try {
    ({ url } = await req.json());
  } catch {
    return json({ error: 'Ungültige Anfrage' }, 400);
  }
  if (typeof url !== 'string' || url.length > 2000 || !isAllowedUrl(url)) {
    return json({ error: 'Bitte einen gültigen Link (https://…) angeben.' }, 400);
  }

  try {
    const html = await fetchPage(url, fetchImpl);
    const recipe = extractRecipe(html);
    if (!recipe) {
      return json({ error: 'Auf dieser Seite wurden keine Rezeptdaten gefunden. Markiere die Zutaten auf der Seite, kopiere sie und füge sie als Text ein.' }, 422);
    }
    return json({ ...recipe, ingredients: recipe.ingredients.slice(0, 200), url });
  } catch (e) {
    const status = e.status || (e.name === 'TimeoutError' ? 504 : 502);
    return json({ error: e.status ? e.message : 'Die Seite konnte nicht geladen werden.' }, status);
  }
}
