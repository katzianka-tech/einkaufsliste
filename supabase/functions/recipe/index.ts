// Einstiegspunkt für Supabase Edge Functions (Deno).
// Logik liegt in handler.js, damit sie auch in Node getestet werden kann.
import { handle } from './handler.js';

Deno.serve((req) => handle(req, fetch, {
  authUrl: `${Deno.env.get('SUPABASE_URL')}/auth/v1/user`,
  apiKey: Deno.env.get('SUPABASE_ANON_KEY'),
}));
