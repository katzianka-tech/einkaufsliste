// Speicher nur auf diesem Gerät (localStorage). Gleiche Schnittstelle wie store-cloud.js.

const KEY = 'einkauf:local:v1';

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && Array.isArray(data.lists) && Array.isArray(data.items)) return data;
  } catch { /* beschädigt oder leer */ }
  return { lists: [], items: [] };
}

function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

const now = () => new Date().toISOString();
const ITEM_FIELDS = ['name', 'amount', 'unit', 'note', 'category', 'checked'];

export function createLocalStore() {
  return {
    mode: 'local',
    canShare: false,
    canFetchRecipe: false,

    async init() {},

    async lists() {
      return load().lists;
    },

    async createList(name) {
      const data = load();
      const list = { id: crypto.randomUUID(), name: name.trim().slice(0, 80) || 'Einkauf', created_at: now() };
      data.lists.push(list);
      save(data);
      return list;
    },

    async joinList() {
      throw new Error('Beitreten geht nur, wenn die App mit Supabase verbunden ist.');
    },

    async renameList(id, name) {
      const data = load();
      const l = data.lists.find((x) => x.id === id);
      if (l) l.name = name.trim().slice(0, 80);
      save(data);
    },

    async leaveList(id) {
      const data = load();
      data.lists = data.lists.filter((l) => l.id !== id);
      data.items = data.items.filter((i) => i.list_id !== id);
      save(data);
    },

    async renewCode() {
      return null;
    },

    async items(listId) {
      return load().items.filter((i) => i.list_id === listId);
    },

    async addItems(listId, items) {
      const data = load();
      const added = items.map((it) => ({
        id: it.id || crypto.randomUUID(),
        list_id: listId,
        name: it.name,
        amount: it.amount || '',
        unit: it.unit || '',
        note: it.note || '',
        category: it.category || '',
        checked: !!it.checked,
        created_at: it.created_at || now(),
        updated_at: now(),
      }));
      data.items.push(...added);
      save(data);
      return added;
    },

    async updateItem(id, patch) {
      const data = load();
      const it = data.items.find((x) => x.id === id);
      if (it) {
        for (const f of ITEM_FIELDS) if (f in patch) it[f] = patch[f];
        it.updated_at = now();
      }
      save(data);
    },

    async deleteItems(ids) {
      const set = new Set(ids);
      const data = load();
      data.items = data.items.filter((i) => !set.has(i.id));
      save(data);
    },

    // Änderungen aus anderen Tabs desselben Browsers
    subscribe(listId, onChange) {
      const h = (e) => { if (e.key === KEY) onChange(); };
      window.addEventListener('storage', h);
      return () => window.removeEventListener('storage', h);
    },

    async fetchRecipe() {
      throw new Error('Rezept-Links brauchen die Supabase-Verbindung. Kopiere stattdessen die Zutaten von der Seite und füge sie als Text ein.');
    },
  };
}
