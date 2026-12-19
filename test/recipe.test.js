import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractRecipe } from '../supabase/functions/recipe/extract.js';
import { handle, isAllowedUrl } from '../supabase/functions/recipe/handler.js';

const JSONLD_PAGE = `<html><head><title>Seite</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
  {"@type":"WebPage","name":"x"},
  {"@type":["Recipe","Thing"],"name":"Älplermagronen &amp; Apfelmus","recipeYield":["4","4 Portionen"],
   "recipeIngredient":["300 g Hörnli","200 g Kartoffeln","1 &frac12; dl Rahm","<b>150 g</b> Gruyère"]}
]}</script></head><body></body></html>`;

const MICRODATA_PAGE = `<html><head><title>Zopf | Rezepte</title></head><body>
<div itemscope itemtype="https://schema.org/Recipe">
<meta itemprop="recipeYield" content="1 Zopf">
<li itemprop="recipeIngredient">500 g Zopfmehl</li>
<li itemprop="recipeIngredient">1 &frac12; TL Salz</li>
</div></body></html>`;

test('JSON-LD mit @graph und Typ als Liste', () => {
  assert.deepEqual(extractRecipe(JSONLD_PAGE), {
    title: 'Älplermagronen & Apfelmus',
    servings: 4,
    ingredients: ['300 g Hörnli', '200 g Kartoffeln', '1 ½ dl Rahm', '150 g Gruyère'],
  });
});

test('Microdata als Rückfall', () => {
  assert.deepEqual(extractRecipe(MICRODATA_PAGE), {
    title: 'Zopf | Rezepte', servings: 1, ingredients: ['500 g Zopfmehl', '1 ½ TL Salz'],
  });
});

test('Seite ohne Rezept', () => {
  assert.equal(extractRecipe('<html><script type="application/ld+json">{bad json</script></html>'), null);
});

test('Interne Adressen sind gesperrt', () => {
  for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://169.254.169.254/latest',
    'http://[::1]/', 'file:///etc/passwd', 'http://intranet/', 'http://2130706433/', 'http://user:pw@example.com/',
    'https://example.com:8443/', 'http://printer.local/']) {
    assert.equal(isAllowedUrl(u), false, u);
  }
  assert.equal(isAllowedUrl('https://www.bettybossi.ch/de/rezepte/rezept/x'), true);
});

test('Funktion: lädt, folgt Weiterleitung, gibt nur Zutaten zurück', async () => {
  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(url);
    if (url === 'https://kurz.example/r') return new Response(null, { status: 301, headers: { location: 'https://rezepte.example/magronen' } });
    return new Response(JSONLD_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  const res = await handle(new Request('https://f/recipe', { method: 'POST', body: JSON.stringify({ url: 'https://kurz.example/r' }) }), fakeFetch);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(calls, ['https://kurz.example/r', 'https://rezepte.example/magronen']);
  assert.equal(body.ingredients.length, 4);
  assert.equal(body.servings, 4);
  assert.ok(!('html' in body));
});

test('Funktion: Weiterleitung ins interne Netz wird blockiert', async () => {
  const fakeFetch = async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } });
  const res = await handle(new Request('https://f/recipe', { method: 'POST', body: JSON.stringify({ url: 'https://evil.example/' }) }), fakeFetch);
  assert.equal(res.status, 400);
});

test('Funktion: ungültige Eingaben', async () => {
  const bad = await handle(new Request('https://f/recipe', { method: 'POST', body: '{"url":"ftp://x.y/"}' }));
  assert.equal(bad.status, 400);
  const get = await handle(new Request('https://f/recipe'));
  assert.equal(get.status, 405);
  const opt = await handle(new Request('https://f/recipe', { method: 'OPTIONS' }));
  assert.equal(opt.headers.get('access-control-allow-origin'), '*');
});

test('Funktion: Seite ohne Rezept gibt verständlichen Hinweis', async () => {
  const res = await handle(new Request('https://f/recipe', { method: 'POST', body: JSON.stringify({ url: 'https://a.example/' }) }),
    async () => new Response('<html><body>Kein Rezept</body></html>'));
  assert.equal(res.status, 422);
  assert.match((await res.json()).error, /keine Rezeptdaten/);
});

test('Anmeldeprüfung: ohne gültige Anmeldung kein Abruf', async () => {
  const opts = { authUrl: 'https://proj.supabase.co/auth/v1/user' };
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push(url);
    if (url === opts.authUrl) return new Response('{}', { status: init.headers.Authorization === 'Bearer gut' ? 200 : 401 });
    return new Response(JSONLD_PAGE);
  };
  const req = (headers) => new Request('https://f/recipe', { method: 'POST', headers, body: JSON.stringify({ url: 'https://rezepte.example/x' }) });

  assert.equal((await handle(req({}), fakeFetch, opts)).status, 401, 'ohne Header');
  assert.equal(calls.length, 0, 'ohne Header wird nicht einmal Supabase gefragt');
  assert.equal((await handle(req({ authorization: 'Bearer schlecht', apikey: 'k' }), fakeFetch, opts)).status, 401, 'falsches Token');
  assert.ok(!calls.includes('https://rezepte.example/x'), 'Seite wird ohne Anmeldung nicht geladen');
  const ok = await handle(req({ authorization: 'Bearer gut', apikey: 'k' }), fakeFetch, opts);
  assert.equal(ok.status, 200, 'gültige Anmeldung');
  assert.equal((await handle(req({ authorization: 'Bearer gut' }), fakeFetch, { ...opts, apiKey: 'ersatz' })).status, 200, 'Ersatz-Schlüssel');
});
