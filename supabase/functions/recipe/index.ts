// Einstiegspunkt für Supabase Edge Functions (Deno).
// Logik liegt in handler.js, damit sie auch in Node getestet werden kann.
import { handle } from './handler.js';

Deno.serve((req: Request) => handle(req));
