// Fasst die Rezept-Funktion zu einer einzigen Datei zusammen, die man im Supabase-Dashboard
// (Edge Functions → Via Editor) einfügen kann. Aufruf: npm run build:function
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../supabase/functions/recipe/', import.meta.url));

export function buildStandalone() {
  const strip = (src) => src
    .replace(/^import .*?;\n/gm, '')
    .replace(/^export (async function|function|const) /gm, '$1 ');
  return [
    '// @ts-nocheck',
    '// AUTOMATISCH ERZEUGT aus extract.js und handler.js (npm run build:function). Nicht von Hand ändern.',
    '// Im Supabase-Dashboard: Edge Functions → neue Funktion "recipe" → diesen ganzen Inhalt einfügen → Deploy.',
    '',
    strip(readFileSync(dir + 'extract.js', 'utf8')).trim(),
    '',
    strip(readFileSync(dir + 'handler.js', 'utf8')).trim(),
    '',
    "Deno.serve((req) => handle(req, fetch, {\n  authUrl: `${Deno.env.get('SUPABASE_URL')}/auth/v1/user`,\n  apiKey: Deno.env.get('SUPABASE_ANON_KEY'),\n}));",
    '',
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(dir + 'standalone.ts', buildStandalone());
  console.log('supabase/functions/recipe/standalone.ts geschrieben');
}
