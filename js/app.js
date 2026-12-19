// Oberfläche der Einkaufsliste. Daten kommen aus store-local.js oder store-cloud.js.
// Alle Texte von Nutzern werden mit textContent gesetzt, nie als HTML.

import { parseText, parseItem, formatItem, scaleAmount, cleanOcrText } from './parse.js';
import { CATEGORIES, categorize, categoryRank } from './categories.js';
import { planMerge } from './merge.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { createLocalStore } from './store-local.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null) n.append(c);
  return n;
};
const CHECK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L19 7"/></svg>';
const MORE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg>';

const state = {
  store: null,
  lists: [],
  listId: localStorage.getItem('einkauf:current') || null,
  items: [],
  unsubscribe: null,
};

// ---------- Hinweise ----------
let toastTimer;
function toast(message, undo, duration) {
  const t = $('toast');
  t.querySelector('span').textContent = message;
  const b = t.querySelector('button');
  b.hidden = !undo;
  b.onclick = undo ? () => { t.hidden = true; undo(); } : null;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, duration || (undo ? 6000 : 3500));
}

function fail(e) {
  console.error(e);
  toast(e?.message || 'Etwas ist schiefgelaufen.');
}

function setSync(text, off = false) {
  const s = $('sync');
  s.textContent = text;
  s.classList.toggle('off', off);
}

// ---------- Laden ----------
async function chooseStore() {
  if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try {
      const { createCloudStore } = await import('./store-cloud.js');
      const s = createCloudStore(SUPABASE_URL, SUPABASE_ANON_KEY);
      await s.init();
      return s;
    } catch (e) {
      // Ohne Netz beim ersten Start oder falsche Einrichtung: klar sagen, nicht still lokal weitermachen,
      // sonst landen Einträge auf dem Gerät statt in der geteilten Liste.
      setSync('nicht verbunden', true);
      throw e;
    }
  }
  return createLocalStore();
}

async function loadLists() {
  state.lists = await state.store.lists();
  if (!state.lists.length) {
    const l = await state.store.createList('Einkauf');
    state.lists = [l];
  }
  if (!state.lists.some((l) => l.id === state.listId)) state.listId = state.lists[0].id;
  localStorage.setItem('einkauf:current', state.listId);
}

async function loadItems() {
  state.items = await state.store.items(state.listId);
  render();
}

let refreshTimer;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(async () => {
    try {
      const prevName = currentList()?.name;
      await loadItems();
      // Listenname könnte sich geändert haben
      if (state.store.mode === 'cloud') {
        state.lists = await state.store.lists();
        if (currentList()?.name !== prevName) renderHeader();
      }
    } catch (e) { console.warn(e); }
  }, 150);
}

function subscribe() {
  state.unsubscribe?.();
  state.unsubscribe = state.store.subscribe(state.listId, scheduleRefresh, (deletedId) => {
    if (state.items.some((i) => i.id === deletedId)) scheduleRefresh();
  });
}

async function switchList(id) {
  state.listId = id;
  localStorage.setItem('einkauf:current', id);
  renderHeader();
  state.items = [];
  render();
  subscribe();
  await loadItems();
}

const currentList = () => state.lists.find((l) => l.id === state.listId);

// ---------- Darstellung ----------
function renderHeader() {
  const l = currentList();
  $('listName').textContent = l ? l.name : 'Einkaufsliste';
  document.title = l ? `${l.name} · Einkaufsliste` : 'Einkaufsliste';
}

function itemRow(it) {
  const qty = [it.amount, it.unit].filter(Boolean).join(' ');
  const main = el('span', { class: 'main' }, qty ? el('span', { class: 'qty', text: qty }) : null, it.name);
  const row = el('li', { class: 'item' + (it.checked ? ' done' : ''), 'data-id': it.id },
    el('button', { class: 'tick', type: 'button', 'aria-pressed': String(it.checked), onclick: () => toggle(it) },
      Object.assign(el('span', { class: 'box' }), { innerHTML: CHECK_SVG }),
      el('span', { class: 'txt' }, main, it.note ? el('span', { class: 'note', text: it.note }) : null)),
    Object.assign(el('button', { class: 'more', type: 'button', 'aria-label': `${it.name} bearbeiten`, onclick: () => openEdit(it) }), { innerHTML: MORE_SVG }));
  return row;
}

function renderProgress(done, total) {
  const bar = $('progress');
  bar.querySelector('span').style.width = total ? `${(done / total) * 100}%` : '0';
  bar.setAttribute('aria-valuemax', String(total));
  bar.setAttribute('aria-valuenow', String(done));
  const text = $('progressText');
  text.hidden = total === 0;
  text.textContent = done === total ? `Alles erledigt (${total})` : `${done} von ${total} erledigt`;
}

function render(flashIds = []) {
  const main = $('list');
  main.textContent = '';
  const open = state.items.filter((i) => !i.checked);
  const done = state.items.filter((i) => i.checked);

  const groups = new Map();
  for (const it of open) {
    const cat = it.category || 'Sonstiges';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(it);
  }
  const cats = [...groups.keys()].sort((a, b) => categoryRank(a) - categoryRank(b) || a.localeCompare(b, 'de'));
  for (const cat of cats) {
    const items = groups.get(cat).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    main.append(el('section', { class: 'group' }, el('h3', { text: cat }), el('ul', {}, ...items.map(itemRow))));
  }

  if (done.length) {
    const clear = el('button', { type: 'button', class: 'link', text: 'Erledigte entfernen', onclick: clearDone });
    main.append(el('section', { class: 'group' },
      el('div', { class: 'done-head' }, el('h3', { text: `Erledigt (${done.length})` }), clear),
      el('ul', {}, ...done.sort((a, b) => a.name.localeCompare(b.name, 'de')).map(itemRow))));
  }

  $('empty').hidden = state.items.length > 0;
  renderProgress(done.length, state.items.length);
  for (const id of flashIds) main.querySelector(`[data-id="${CSS.escape(id)}"]`)?.classList.add('flash');
}

// ---------- Aktionen ----------
async function mutate(optimistic, action) {
  optimistic();
  render();
  try {
    await action();
  } catch (e) {
    fail(e);
    await loadItems().catch(() => {});
  }
}

function toggle(it) {
  const checked = !it.checked;
  mutate(() => { it.checked = checked; }, () => state.store.updateItem(it.id, { checked }));
}

/** Fügt Posten hinzu und führt Duplikate mit offenen Posten zusammen. */
async function addParsed(parsed) {
  const incoming = parsed.map((p) => ({ ...p, id: crypto.randomUUID(), category: p.category || categorize(p.name) }));
  const { add, update } = planMerge(state.items, incoming);
  const now = new Date().toISOString();
  await mutate(() => {
    for (const u of update) Object.assign(state.items.find((i) => i.id === u.id), u.patch);
    state.items.push(...add.map((a) => ({ ...a, list_id: state.listId, checked: false, created_at: now })));
  }, async () => {
    await state.store.addItems(state.listId, add);
    for (const u of update) await state.store.updateItem(u.id, u.patch);
  });
  render([...add.map((a) => a.id), ...update.map((u) => u.id)]);
  return { added: add.length, merged: update.length };
}

function summary({ added, merged }) {
  const parts = [];
  if (added) parts.push(`${added} Artikel hinzugefügt`);
  if (merged) parts.push(`${merged} mit bestehenden zusammengelegt`);
  return parts.join(', ') || 'Nichts Neues';
}

async function removeItems(ids, message, undoDuration) {
  const removed = state.items.filter((i) => ids.includes(i.id));
  await mutate(() => { state.items = state.items.filter((i) => !ids.includes(i.id)); },
    () => state.store.deleteItems(ids));
  toast(message, async () => {
    await mutate(() => { state.items.push(...removed); }, () => state.store.addItems(state.listId, removed));
  }, undoDuration);
}

function clearDone() {
  const ids = state.items.filter((i) => i.checked).map((i) => i.id);
  removeItems(ids, `${ids.length} erledigte entfernt`);
}

// Schnelleingabe: auch mehrere Artikel auf einmal ("Milch, Eier, Brot")
$('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('addInput');
  const text = input.value.trim();
  if (!text) return;
  const { items, urls } = parseText(text);
  if (!items.length && urls.length) {
    input.value = '';
    openImport(text);
    return;
  }
  // Einzelner Eintrag ohne Treffer im Parser (z. B. nur Satzzeichen): so übernehmen, wie getippt
  const list = items.length ? items : [{ ...parseItem(text), category: categorize(text) }];
  input.value = '';
  const r = await addParsed(list.map(({ done, ...rest }) => rest));
  if (r.merged) toast(summary(r));
});

// ---------- Bearbeiten ----------
let editing = null;
function openEdit(it) {
  editing = it;
  $('editText').value = formatItem(it);
  const sel = $('editCat');
  sel.textContent = '';
  const cats = CATEGORIES.includes(it.category) || !it.category ? CATEGORIES : [...CATEGORIES, it.category];
  for (const c of cats) sel.append(el('option', { value: c, text: c }));
  sel.value = it.category || 'Sonstiges';
  $('dlgEdit').showModal();
}

$('dlgEdit').addEventListener('close', () => {
  const it = editing;
  editing = null;
  if (!it || $('dlgEdit').returnValue !== 'save') return;
  const parsed = parseItem($('editText').value);
  if (!parsed.name) return;
  const patch = { ...parsed, category: $('editCat').value === 'Sonstiges' ? '' : $('editCat').value };
  mutate(() => Object.assign(it, patch), () => state.store.updateItem(it.id, patch));
});

$('editDelete').addEventListener('click', () => {
  const it = editing;
  editing = null;
  $('dlgEdit').close();
  if (it) removeItems([it.id], `„${it.name}" gelöscht`);
});

// ---------- Listen ----------
function renderLists() {
  const ul = $('listsUl');
  ul.textContent = '';
  for (const l of state.lists) {
    ul.append(el('li', {}, el('button', {
      type: 'button',
      class: l.id === state.listId ? 'current' : '',
      onclick: async () => { $('dlgLists').close(); if (l.id !== state.listId) await switchList(l.id).catch(fail); },
    }, el('span', { text: l.name }), l.id === state.listId ? el('small', { text: 'aktuell' }) : null)));
  }
  const cloud = state.store.mode === 'cloud';
  $('joinRow').hidden = !cloud;
  $('renameInput').value = currentList()?.name || '';
  $('leaveBtn').textContent = cloud ? 'Liste verlassen' : 'Liste löschen';
}

$('listBtn').addEventListener('click', () => { renderLists(); $('dlgLists').showModal(); });

$('createList').addEventListener('click', async () => {
  const name = $('newListName').value.trim();
  if (!name) { $('newListName').focus(); return; }
  try {
    const l = await state.store.createList(name);
    state.lists.push(l);
    $('newListName').value = '';
    $('dlgLists').close();
    await switchList(l.id);
  } catch (e) { fail(e); }
});

async function join(code) {
  const l = await state.store.joinList(code);
  state.lists = await state.store.lists();
  await switchList(l.id);
  toast(`Du bist jetzt bei „${l.name}" dabei`);
}

$('joinBtn').addEventListener('click', async () => {
  const code = $('joinCode').value.trim();
  if (!code) { $('joinCode').focus(); return; }
  try {
    await join(code);
    $('joinCode').value = '';
    $('dlgLists').close();
  } catch (e) { fail(e); }
});

$('renameBtn').addEventListener('click', async () => {
  const name = $('renameInput').value.trim();
  if (!name) return;
  try {
    await state.store.renameList(state.listId, name);
    currentList().name = name;
    renderHeader();
    renderLists();
  } catch (e) { fail(e); }
});

// Alle Artikel löschen, auch nicht abgehakte. Schutz vor Versehen: versteckt unter "Diese Liste verwalten",
// Rückfrage mit Anzahl, danach 10 Sekunden "Rückgängig".
$('clearAllBtn').addEventListener('click', () => {
  const n = state.items.length;
  const l = currentList();
  if (!n) { toast('Die Liste ist schon leer.'); return; }
  const shared = state.store.mode === 'cloud' ? '\n\nAchtung: Die Artikel verschwinden auch bei allen, mit denen du die Liste teilst.' : '';
  if (!confirm(`Wirklich alle ${n} Artikel aus „${l.name}" löschen, auch die noch nicht eingekauften?${shared}`)) return;
  $('dlgLists').close();
  removeItems(state.items.map((i) => i.id), `Alle ${n} Artikel gelöscht`, 10000);
});

$('leaveBtn').addEventListener('click', async () => {
  const l = currentList();
  const cloud = state.store.mode === 'cloud';
  const q = cloud
    ? `„${l.name}" verlassen? Die anderen behalten die Liste. Wenn du die letzte Person bist, wird sie gelöscht.`
    : `„${l.name}" mit allen Artikeln löschen?`;
  if (!confirm(q)) return;
  try {
    await state.store.leaveList(l.id);
    $('dlgLists').close();
    state.lists = state.lists.filter((x) => x.id !== l.id);
    if (!state.lists.length) state.lists = [await state.store.createList('Einkauf')];
    await switchList(state.lists[0].id);
  } catch (e) { fail(e); }
});

// ---------- Teilen ----------
const inviteLink = (code) => `${location.origin}${location.pathname}?join=${encodeURIComponent(code)}`;
const prettyCode = (c) => (c ? `${c.slice(0, 5)}-${c.slice(5)}` : '');

function listAsText() {
  const open = state.items.filter((i) => !i.checked)
    .sort((a, b) => categoryRank(a.category || 'Sonstiges') - categoryRank(b.category || 'Sonstiges'));
  return `${currentList()?.name || 'Einkaufsliste'}\n` + open.map((i) => `- ${formatItem(i)}`).join('\n');
}

async function shareOrCopy(data, copyText) {
  if (navigator.share) {
    try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  await navigator.clipboard.writeText(copyText);
  toast('In die Zwischenablage kopiert');
}

$('shareBtn').addEventListener('click', () => {
  const cloud = state.store.canShare;
  $('shareCloud').hidden = !cloud;
  $('shareLocal').hidden = cloud;
  if (cloud) $('shareCode').textContent = prettyCode(currentList()?.join_code);
  $('dlgShare').showModal();
});

$('shareLink').addEventListener('click', () => {
  const l = currentList();
  const link = inviteLink(l.join_code);
  shareOrCopy({ title: l.name, text: `Hier ist unsere Einkaufsliste „${l.name}":`, url: link }, link).catch(fail);
});
$('copyLink').addEventListener('click', () => {
  navigator.clipboard.writeText(inviteLink(currentList().join_code)).then(() => toast('Link kopiert'), fail);
});
$('renewCode').addEventListener('click', async () => {
  if (!confirm('Neuen Code erzeugen? Wer schon dabei ist, bleibt dabei. Der alte Code und Link funktionieren dann nicht mehr.')) return;
  try {
    const code = await state.store.renewCode(state.listId);
    currentList().join_code = code;
    $('shareCode').textContent = prettyCode(code);
  } catch (e) { fail(e); }
});
$('shareText').addEventListener('click', () => {
  const text = listAsText();
  shareOrCopy({ text }, text).catch(fail);
});

// ---------- Import ----------
let preview = { rows: [], servings: null, urls: [] };

function showStep(n) {
  $('impStep1').hidden = n !== 1;
  $('impStep2').hidden = n !== 2;
}

function impError(msg) {
  $('impError').textContent = msg || '';
  $('impError').hidden = !msg;
}

function openImport(text = '') {
  $('impText').value = text;
  impError('');
  showStep(1);
  if (!$('dlgImport').open) $('dlgImport').showModal();
}

$('importBtn').addEventListener('click', () => openImport());

$('impPaste').addEventListener('click', async () => {
  try {
    // Bild in der Zwischenablage? (nicht alle Browser unterstützen das)
    if (navigator.clipboard.read) {
      try {
        const items = await navigator.clipboard.read();
        const files = [];
        for (const it of items) {
          const type = it.types.find((t) => t.startsWith('image/'));
          if (type) files.push(new File([await it.getType(type)], 'zwischenablage', { type }));
        }
        if (files.length) { importImages(files); return; }
      } catch { /* weiter mit Text */ }
    }
    const t = await navigator.clipboard.readText();
    $('impText').value = t;
  } catch {
    impError('Zugriff auf die Zwischenablage nicht erlaubt. Bitte lange ins Textfeld tippen und „Einfügen" wählen.');
  }
});

// ---------- Bilder: Screenshot auswählen, einfügen oder hineinziehen ----------
function setProgress(label, value) {
  const box = $('impProgress');
  box.hidden = label == null;
  if (label == null) return;
  box.querySelector('span').textContent = value > 0 ? `${label} … ${Math.round(value * 100)} %` : `${label} …`;
  box.querySelector('progress').value = value || 0;
}

let ocrBusy = false;
async function importImages(files) {
  const images = [...files].filter((f) => f.type.startsWith('image/'));
  if (!images.length || ocrBusy) return;
  if (images.some((f) => f.size > 25_000_000)) { impError('Bild ist zu gross (max. 25 MB).'); return; }
  ocrBusy = true;
  impError('');
  for (const id of ['impNext', 'impPaste']) $(id).disabled = true;
  setProgress('Starte Texterkennung', 0);
  try {
    const { recognizeImages } = await import('./ocr.js');
    const raw = await recognizeImages(images, setProgress);
    const text = cleanOcrText(raw);
    const box = $('impText');
    box.value = [box.value.trim(), text].filter(Boolean).join('\n\n');
    const parsed = parseText(box.value);
    if (!parsed.items.length) {
      impError('Im Bild wurden keine Zutaten erkannt. Ist der Text gut lesbar und nicht zu klein? Du kannst ihn auch abtippen.');
      return;
    }
    buildPreview(parsed.items, { title: 'Aus Bild erkannt', servings: parsed.servings, urls: parsed.urls });
  } catch (e) {
    impError(e.message);
  } finally {
    ocrBusy = false;
    setProgress(null);
    for (const id of ['impNext', 'impPaste']) $(id).disabled = false;
  }
}

$('impImage').addEventListener('change', (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  importImages(files);
});

// Screenshot aus der Zwischenablage (z. B. Cmd+Shift+4 am Mac, dann Cmd+V)
$('impText').addEventListener('paste', (e) => {
  const files = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
  if (files.length) { e.preventDefault(); importImages(files); }
});

// Bild oder Textdatei ins Textfeld ziehen
$('impText').addEventListener('dragover', (e) => { e.preventDefault(); $('impText').classList.add('drop'); });
$('impText').addEventListener('dragleave', () => $('impText').classList.remove('drop'));
$('impText').addEventListener('drop', async (e) => {
  e.preventDefault();
  $('impText').classList.remove('drop');
  const files = [...e.dataTransfer.files];
  const text = files.find((f) => !f.type.startsWith('image/') && f.size < 1_000_000);
  if (text) $('impText').value = await text.text();
  importImages(files);
});

$('impFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 1_000_000) { impError('Datei ist zu gross (max. 1 MB).'); return; }
  $('impText').value = await f.text();
  e.target.value = '';
});

function buildPreview(items, { title = 'Vorschau', servings = null, urls = [] } = {}) {
  preview = { rows: items.map((it) => ({ ...it, on: !it.done })), servings, urls };
  $('impTitle').textContent = title;
  $('impServings').hidden = !servings;
  if (servings) {
    $('impServFrom').textContent = servings;
    $('impServTo').value = servings;
  }
  const recipeBtn = $('impRecipe');
  recipeBtn.hidden = !urls.length;
  if (urls.length) {
    let host = urls[0];
    try { host = new URL(urls[0]).hostname.replace(/^www\./, ''); } catch { /* bleibt */ }
    recipeBtn.textContent = `Zutaten von ${host} laden`;
  }
  renderPreview();
  showStep(2);
}

function renderPreview() {
  const ul = $('impRows');
  ul.textContent = '';
  for (const r of preview.rows) {
    const text = el('input', { type: 'text', value: formatItem(r), 'aria-label': 'Artikel' });
    const cat = el('span', { class: 'cat', text: r.category || '' });
    text.addEventListener('input', () => {
      const p = parseItem(text.value);
      Object.assign(r, p, { category: categorize(p.name) || r.category });
      cat.textContent = r.category || '';
    });
    const box = el('input', { type: 'checkbox', 'aria-label': 'übernehmen' });
    box.checked = r.on;
    const li = el('li', { class: r.on ? '' : 'off' }, box, text, cat);
    box.addEventListener('change', () => { r.on = box.checked; li.className = r.on ? '' : 'off'; updateApply(); });
    ul.append(li);
  }
  updateApply();
}

function updateApply() {
  const n = preview.rows.filter((r) => r.on && r.name).length;
  $('impApply').textContent = n ? `${n} übernehmen` : 'Übernehmen';
  $('impApply').disabled = !n;
}

async function loadRecipe(url) {
  const btn = $('impNext');
  btn.disabled = true;
  btn.textContent = 'Lade Rezept…';
  try {
    const r = await state.store.fetchRecipe(url);
    const { items } = parseText(r.ingredients.join('\n'));
    if (!items.length) throw new Error('Das Rezept enthält keine lesbaren Zutaten.');
    buildPreview(items, { title: r.title || 'Rezept', servings: r.servings });
  } finally {
    btn.disabled = false;
    btn.textContent = 'Weiter';
  }
}

$('impNext').addEventListener('click', async () => {
  impError('');
  const text = $('impText').value;
  const parsed = parseText(text);
  try {
    if (!parsed.items.length && parsed.urls.length) {
      await loadRecipe(parsed.urls[0]);
      return;
    }
    if (!parsed.items.length) {
      impError('Keine Artikel erkannt. Steht pro Zeile oder durch Komma getrennt je ein Artikel?');
      return;
    }
    buildPreview(parsed.items, { servings: parsed.servings, urls: parsed.urls });
  } catch (e) {
    impError(e.message);
  }
});

$('impRecipe').addEventListener('click', async () => {
  showStep(1);
  try { await loadRecipe(preview.urls[0]); } catch (e) { impError(e.message); }
});

$('impBack').addEventListener('click', () => showStep(1));

$('impApply').addEventListener('click', async () => {
  const from = preview.servings;
  const to = Number($('impServTo').value);
  const factor = from && to > 0 ? to / from : 1;
  const chosen = preview.rows
    .filter((r) => r.on && r.name)
    .map(({ name, amount, unit, note, category }) => ({ name, amount: scaleAmount(amount, factor), unit, note, category }));
  $('dlgImport').close();
  const r = await addParsed(chosen);
  toast(summary(r));
});

// ---------- Start ----------
async function handleUrlParams() {
  const p = new URLSearchParams(location.search);
  const code = p.get('join');
  // Geteilter Text von anderen Apps (Android: "Teilen" → Einkaufsliste)
  // Der Titel ist meist ein Seiten- oder Chatname, kein Artikel; nur verwenden, wenn sonst nichts kam.
  const sharedText = [p.get('text'), p.get('url')].filter(Boolean).join('\n');
  const shared = sharedText || p.get('title') || '';
  if (code || shared) history.replaceState(null, '', location.pathname);
  if (code) {
    if (state.store.mode !== 'cloud') toast('Zum Beitreten muss die App mit Supabase verbunden sein.');
    else await join(code).catch(fail);
  }
  if (shared) openImport(shared);
}

async function start() {
  try {
    state.store = await chooseStore();
    if (state.store.mode === 'cloud') setSync(navigator.onLine ? 'live' : 'offline', !navigator.onLine);
    await loadLists();
    renderHeader();
    subscribe();
    await loadItems();
    await handleUrlParams();
  } catch (e) {
    fail(e);
    // Ohne geladene Liste nichts annehmen, sonst gehen Eingaben verloren
    for (const id of ['addInput', 'importBtn', 'shareBtn', 'listBtn']) $(id).disabled = true;
    $('addForm').querySelector('button[type=submit]').disabled = true;
    $('list').textContent = '';
    $('empty').hidden = false;
    $('empty').textContent = `Verbindung fehlgeschlagen: ${e.message}`;
  }
}

window.addEventListener('online', () => {
  if (state.store?.mode !== 'cloud') return;
  setSync('live');
  subscribe();
  scheduleRefresh();
});
window.addEventListener('offline', () => { if (state.store?.mode === 'cloud') setSync('offline', true); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.store) scheduleRefresh();
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();
