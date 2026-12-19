import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildStandalone } from '../scripts/build-standalone.mjs';

const file = readFileSync(new URL('../supabase/functions/recipe/standalone.ts', import.meta.url), 'utf8');

test('standalone.ts ist aktuell (sonst: npm run build:function)', () => {
  assert.equal(file, buildStandalone());
});

test('standalone.ts läuft eigenständig ohne Imports', async () => {
  assert.doesNotMatch(file, /^\s*(import|export)\s/m);
  let served;
  const Deno = { serve: (fn) => { served = fn; } };
  // Datei ausführen wie Deno es täte, mit nachgebildetem Deno.serve
  new Function('Deno', file)(Deno);
  assert.equal(typeof served, 'function');
  const res = await served(new Request('https://f/recipe', { method: 'POST', body: '{"url":"http://127.0.0.1/"}' }));
  assert.equal(res.status, 400);
  const opt = await served(new Request('https://f/recipe', { method: 'OPTIONS' }));
  assert.equal(opt.headers.get('access-control-allow-origin'), '*');
});
