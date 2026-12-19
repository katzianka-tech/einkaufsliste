// Verbindung zu Supabase für das Teilen mit Live-Sync.
// Leer lassen = die App speichert nur auf diesem Gerät.
// Werte findest du im Supabase-Dashboard unter Project Settings → API (bzw. "API Keys").
// Der "anon"/"publishable" Schlüssel ist für den Browser gedacht und darf öffentlich sein;
// geschützt werden die Daten durch die Regeln in supabase/schema.sql.
// NIEMALS den "service_role"/"secret" Schlüssel hier eintragen.

export const SUPABASE_URL = 'https://malqwvgiogxdnaendlsx.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_bdyGb3EU0lSgS1HnFrTC7g_JZvUEcNh';
