// Liest Titel, Portionen und Zutaten aus dem HTML einer Rezeptseite.
// Die meisten Rezeptseiten liefern dafür strukturierte Daten nach schema.org/Recipe
// (für Suchmaschinen), meist als JSON-LD, seltener als Microdata.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°' };

export function decodeEntities(s) {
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
export function extractRecipe(html) {
  return fromJsonLd(html) ?? fromMicrodata(html);
}
