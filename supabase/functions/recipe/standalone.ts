// @ts-nocheck
// AUTOMATISCH ERZEUGT aus extract.js und handler.js (npm run build:function). Nicht von Hand ändern.
// Im Supabase-Dashboard: Edge Functions → neue Funktion "recipe" → diesen ganzen Inhalt einfügen → Deploy.

// Liest Titel, Portionen und Zutaten aus dem HTML einer Rezeptseite.
// Die meisten Rezeptseiten liefern dafür strukturierte Daten nach schema.org/Recipe
// (für Suchmaschinen), meist als JSON-LD, seltener als Microdata.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°' };

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function clean(s) {
  return decodeEntities(String(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function isRecipe(node) {
  const t = node && node['@type'];
  return t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'));
}

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (isRecipe(node)) return node;
  for (const key of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemListElement', 'item']) {
    const r = findRecipe(node[key], depth + 1);
    if (r) return r;
  }
  return null;
}

function parseServings(y) {
  const v = Array.isArray(y) ? y.find((x) => /\d/.test(String(x))) ?? y[0] : y;
  const m = String(v ?? '').match(/\d+/);
  return m ? +m[0] : null;
}

function fromJsonLd(html) {
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let raw = m[1].trim().replace(/^<!--|-->$/g, '').replace(/^\/\*<!\[CDATA\[\*\/|\/\*\]\]>\*\/$/g, '').trim();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      // Manche Seiten haben Zeilenumbrüche oder Steuerzeichen in Strings
      try {
        data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' '));
      } catch {
        continue;
      }
    }
    const recipe = findRecipe(data);
    if (!recipe) continue;
    let ingredients = recipe.recipeIngredient ?? recipe.ingredients ?? [];
    if (typeof ingredients === 'string') ingredients = ingredients.split(/\n|,(?!\d)/);
    ingredients = ingredients.map((i) => clean(typeof i === 'object' ? i.name ?? i.text ?? '' : i)).filter(Boolean);
    if (!ingredients.length) continue;
    return {
      title: clean(recipe.name ?? ''),
      servings: parseServings(recipe.recipeYield),
      ingredients,
    };
  }
  return null;
}

function fromMicrodata(html) {
  const re = /<([a-z0-9]+)[^>]*itemprop\s*=\s*["'](?:recipeIngredient|ingredients)["'][^>]*>([\s\S]*?)<\/\1>/gi;
  const ingredients = [];
  let m;
  while ((m = re.exec(html))) {
    const text = clean(m[2]);
    if (text) ingredients.push(text);
  }
  if (!ingredients.length) return null;
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const yieldMatch = html.match(/itemprop\s*=\s*["']recipeYield["'][^>]*?(?:content\s*=\s*["']([^"']*)["'][^>]*>|>([\s\S]*?)<)/i);
  return {
    title: title ? clean(title[1]) : '',
    servings: yieldMatch ? parseServings(yieldMatch[1] ?? yieldMatch[2]) : null,
    ingredients,
  };
}

/** Liefert { title, servings, ingredients[] } oder null, wenn die Seite keine Rezeptdaten enthält. */
function extractRecipe(html) {
  return fromJsonLd(html) ?? fromMicrodata(html);
}

// Server-Funktion: lädt eine Rezeptseite und gibt nur die Zutatenliste zurück.
// Läuft auf Supabase (Deno). Gibt bewusst kein HTML zurück, damit die Funktion
// nicht als allgemeiner Proxy für beliebige Seiten missbraucht werden kann.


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
function isAllowedUrl(raw) {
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
async function handle(req, fetchImpl = fetch, opts = {}) {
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

Deno.serve((req) => handle(req, fetch, {
  authUrl: `${Deno.env.get('SUPABASE_URL')}/auth/v1/user`,
  apiKey: Deno.env.get('SUPABASE_ANON_KEY'),
}));
