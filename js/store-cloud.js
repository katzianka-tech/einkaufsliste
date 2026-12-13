// Speicher in Supabase mit Live-Sync. Gleiche Schnittstelle wie store-local.js.
// Jedes Gerät meldet sich anonym an; Zugriff auf eine Liste bekommt man über den Einladungscode.

const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const ITEM_FIELDS = ['name', 'amount', 'unit', 'note', 'category', 'checked'];
const CACHE = 'einkauf:cloud-cache:v1';

function friendly(error) {
  if (!error) return null;
  const msg = error.message || String(error);
  if (/Failed to fetch|NetworkError|Load failed|fetch/i.test(msg) && !navigator.onLine) {
    return new Error('Keine Internetverbindung. Änderungen sind erst wieder möglich, wenn du online bist.');
  }
  if (/Einladungscode nicht gefunden/.test(msg)) return new Error('Diesen Einladungscode gibt es nicht. Bitte prüfen.');
  if (/Anonymous sign-ins are disabled/i.test(msg)) {
    return new Error('Im Supabase-Projekt sind anonyme Anmeldungen ausgeschaltet (Authentication → Sign In / Providers → "Allow anonymous sign-ins").');
  }
  return new Error(msg);
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; }
}
function writeCache(patch) {
  localStorage.setItem(CACHE, JSON.stringify({ ...readCache(), ...patch }));
}

export function createCloudStore(url, key) {
  let sb = null;

  async function call(promise) {
    const { data, error } = await promise;
    if (error) throw friendly(error);
    return data;
  }

  return {
    mode: 'cloud',
    canShare: true,
    canFetchRecipe: true,

    async init() {
      const { createClient } = await import(SUPABASE_JS);
      sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'einkauf-auth' } });
      const { data } = await sb.auth.getSession();
      if (!data.session) {
        const { error } = await sb.auth.signInAnonymously();
        if (error) throw friendly(error);
      }
    },

    async lists() {
      try {
        const rows = await call(sb.from('lists').select('id, name, join_code, created_at').order('created_at'));
        writeCache({ lists: rows });
        return rows;
      } catch (e) {
        const c = readCache();
        if (!navigator.onLine && c.lists) return c.lists;
        throw e;
      }
    },

    async createList(name) {
      return call(sb.rpc('create_list', { p_name: name.trim() || 'Einkauf' }));
    },

    async joinList(code) {
      return call(sb.rpc('join_list', { p_code: code }));
    },

    async renameList(id, name) {
      await call(sb.from('lists').update({ name: name.trim().slice(0, 80) }).eq('id', id));
    },

    async leaveList(id) {
      await call(sb.rpc('leave_list', { p_list: id }));
    },

    async renewCode(id) {
      return call(sb.rpc('renew_join_code', { p_list: id }));
    },

    async items(listId) {
      try {
        const rows = await call(sb.from('items').select('*').eq('list_id', listId).order('created_at'));
        writeCache({ ['items:' + listId]: rows });
        return rows;
      } catch (e) {
        const c = readCache()['items:' + listId];
        if (!navigator.onLine && c) return c;
        throw e;
      }
    },

    async addItems(listId, items) {
      if (!items.length) return [];
      const rows = items.map((it) => ({
        id: it.id || crypto.randomUUID(),
        list_id: listId,
        name: it.name.slice(0, 120),
        amount: (it.amount || '').slice(0, 30),
        unit: (it.unit || '').slice(0, 20),
        note: (it.note || '').slice(0, 200),
        category: (it.category || '').slice(0, 40),
        checked: !!it.checked,
      }));
      return call(sb.from('items').insert(rows).select());
    },

    async updateItem(id, patch) {
      const clean = {};
      for (const f of ITEM_FIELDS) if (f in patch) clean[f] = patch[f];
      await call(sb.from('items').update(clean).eq('id', id));
    },

    async deleteItems(ids) {
      if (!ids.length) return;
      await call(sb.from('items').delete().in('id', ids));
    },

    // Live-Updates: Einfügen/Ändern gefiltert auf die Liste. Löschereignisse lassen sich bei Supabase
    // nicht filtern und enthalten nur die ID; die App prüft selbst, ob die ID zu ihrer Liste gehört.
    subscribe(listId, onChange, onDelete) {
      const ch = sb
        .channel('list-' + listId)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'items', filter: `list_id=eq.${listId}` }, onChange)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'items', filter: `list_id=eq.${listId}` }, onChange)
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'items' }, (p) => onDelete?.(p.old?.id))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'lists', filter: `id=eq.${listId}` }, onChange)
        .subscribe();
      return () => sb.removeChannel(ch);
    },

    async fetchRecipe(link) {
      const { data, error } = await sb.functions.invoke('recipe', { body: { url: link } });
      if (error) {
        // Fehlermeldung der Funktion auslesen, falls vorhanden
        let msg = error.message;
        try { msg = (await error.context.json()).error || msg; } catch { /* keine JSON-Antwort */ }
        if (/Failed to send a request|not found/i.test(msg)) {
          msg = 'Der Rezept-Import ist im Supabase-Projekt nicht eingerichtet (Funktion "recipe" fehlt).';
        }
        throw new Error(msg);
      }
      return data;
    },
  };
}
