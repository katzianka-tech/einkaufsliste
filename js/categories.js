// Ordnet Artikel einer Abteilung zu, damit die Liste in der Reihenfolge des Ladens sortiert ist.
// Deutsche Wörter sind oft zusammengesetzt; das Grundwort steht hinten ("Hafermilch" ist Milch,
// "Milchschokolade" ist Schokolade). Deshalb gewinnt das Stichwort, das am weitesten hinten endet.

export const CATEGORIES = [
  'Obst & Gemüse',
  'Brot & Backwaren',
  'Milch & Käse',
  'Fleisch & Fisch',
  'Vorrat',
  'Backen & Gewürze',
  'Süsses & Snacks',
  'Tiefkühl',
  'Getränke',
  'Drogerie',
  'Haushalt',
  'Sonstiges',
];

// Stichworte in Kleinbuchstaben. "=" vorne heisst: nur als ganzes Wort.
const KEYWORDS = {
  'Obst & Gemüse': [
    'apfel', 'äpfel', 'birne', 'banane', 'orange', 'mandarine', 'clementine', 'zitrone', 'limette', 'grapefruit',
    'traube', 'beere', 'kirsche', 'pflaume', 'zwetschge', 'aprikose', 'pfirsich', 'nektarine', 'melone', 'ananas',
    'mango', 'kiwi', 'avocado', 'granatapfel', 'feige', 'dattel', 'rhabarber', 'obst', 'früchte', 'frucht',
    'tomate', 'gurke', 'salat', 'karotte', 'möhre', 'rüebli', 'zwiebel', 'knoblauch', 'kartoffel', 'paprika',
    'peperoni', 'zucchetti', 'zucchini', 'aubergine', 'brokkoli', 'broccoli', 'blumenkohl', 'kohl', 'kohlrabi',
    'lauch', 'porree', 'sellerie', 'spinat', 'mangold', 'rucola', 'fenchel', 'spargel', 'pilz', 'champignon',
    'kürbis', 'mais', 'radieschen', 'rettich', 'randen', 'rote bete', 'ingwer', 'chili', 'petersilie',
    'schnittlauch', 'basilikum', 'koriander', 'dill', 'minze', 'rosmarin', 'thymian', 'kresse', 'erbse', 'bohne',
    'süsskartoffel', 'pastinake', 'schalotte', 'frühlingszwiebel', 'gemüse', 'kräuter', 'nüsslisalat', 'endivie',
    'chicorée', 'artischocke', '=lemon', 'apple', 'tomato', 'onion', 'garlic', 'potato', 'carrot', 'lettuce',
  ],
  'Brot & Backwaren': [
    'brot', 'brötchen', 'semmel', 'weggli', 'gipfeli', 'croissant', 'zopf', 'toast', 'baguette', 'bürli',
    'brezel', 'laugen', 'knäcke', 'zwieback', 'kuchen', 'wähe', 'tortilla', 'wrap', 'fladenbrot', 'pita',
    'bagel', 'muffin', 'bread',
  ],
  'Milch & Käse': [
    'milch', 'joghurt', 'jogurt', 'yoghurt', 'quark', 'rahm', 'sahne', 'butter', 'käse', 'mozzarella', 'feta',
    'parmesan', 'gruyère', 'emmentaler', 'mascarpone', 'ricotta', 'frischkäse', 'hüttenkäse', 'skyr', 'kefir',
    'buttermilch', 'creme fraiche', 'crème fraîche', 'schmand', 'margarine', 'eier', '=ei', 'pudding', 'mozarella',
    'halloumi', 'raclette', 'fondue', 'cheese', 'milk', 'yogurt', 'eggs', 'cream', 'tofu',
  ],
  'Fleisch & Fisch': [
    'fleisch', 'hack', 'rind', 'schwein', 'kalb', 'lamm', 'poulet', 'hähnchen', 'huhn', 'hühner', 'pute',
    'truthahn', 'wurst', 'würstchen', 'cervelat', 'salami', 'schinken', 'speck', 'bacon', 'lachs', 'thunfisch',
    'fisch', 'forelle', 'kabeljau', 'dorsch', 'garnele', 'crevette', 'shrimp', 'steak', 'filet', 'geschnetzeltes',
    'bratwurst', 'aufschnitt', 'chicken', 'beef', 'pork', 'salmon', 'mett', 'leberkäse', 'fleischkäse',
  ],
  Vorrat: [
    'nudeln', 'pasta', 'spaghetti', 'penne', 'hörnli', 'reis', 'risotto', 'couscous', 'bulgur', 'quinoa',
    'linsen', 'kichererbsen', 'polenta', 'haferflocken', 'müesli', 'müsli', 'cornflakes', 'flocken', 'konserve',
    'tomatenmark', 'passata', 'pelati', 'passierte tomaten', 'brühe', 'bouillon', 'suppe', 'sauce', 'sosse',
    'soße', 'ketchup', 'mayo', 'senf', 'essig', 'öl', 'oil', 'honig', 'konfitüre', 'marmelade', 'nutella',
    'aufstrich', 'erdnussbutter', 'kaffee', 'tee', 'kakao', 'ovomaltine', 'oliven', 'kapern', 'essiggurke',
    'cornichons', 'pesto', 'sojasauce', 'kokosmilch', 'gnocchi', 'lasagne', 'tortellini', 'ravioli', 'rice',
    'noodles', 'sauerkraut', 'konserven', 'dosentomaten',
  ],
  'Backen & Gewürze': [
    'zucker', 'vanille', 'backpulver', 'natron', 'hefe', 'gelatine', 'stärke', 'maizena', 'puderzucker',
    'kakaopulver', 'schokostreusel', 'mandeln', 'haselnüsse', 'baumnüsse', 'walnüsse', 'nüsse', 'rosinen',
    'salz', 'pfeffer', 'gewürz', 'zimt', 'muskat', 'kurkuma', 'curry', 'kreuzkümmel', 'kümmel', 'oregano',
    'paprikapulver', 'chiliflocken', 'lorbeer', 'nelke', 'sugar', 'salt', 'pepper', 'kokosraspel', 'sesam',
    'leinsamen', 'chiasamen', 'kerne', 'mehl', 'flour',
  ],
  'Süsses & Snacks': [
    'schokolade', 'schoggi', 'praline', 'bonbon', 'gummibärchen', 'gummi', 'chips', 'nachos', 'popcorn',
    'salzstangen', 'cracker', 'kekse', 'guetzli', 'biskuit', 'riegel', 'snack', 'erdnüsse', 'pistazien',
    'cashew', 'chocolate', 'cookies',
  ],
  Tiefkühl: [
    'tiefkühl', 'gefroren', 'glace', 'eis', 'eiscreme', 'pizza', 'pommes', 'fischstäbchen', 'frozen',
    'ice cream', 'eiswürfel',
  ],
  Getränke: [
    'wasser', 'mineral', 'saft', 'sirup', 'limonade', 'cola', 'eistee', 'bier', 'wein', 'prosecco', 'sekt',
    'champagner', 'schnaps', 'gin', 'rum', 'whisky', 'wodka', 'vodka', 'getränk', 'rivella', 'süssmost', 'most',
    'smoothie', 'energy', 'juice', 'water', 'beer', 'wine', 'tonic',
  ],
  Drogerie: [
    'zahnpasta', 'zahnbürste', 'zahnseide', 'shampoo', 'duschgel', 'duschmittel', 'seife', 'deo', 'creme',
    'lotion', 'rasier', 'binden', 'tampons', 'windeln', 'feuchttücher', 'wattestäbchen', 'watte', 'taschentücher',
    'nastücher', 'pflaster', 'sonnencreme', 'haargel', 'spülung', 'kosmetik', 'make-up', 'tabletten',
    'medikament', 'vitamin', 'toothpaste', 'tampon', 'kondome',
  ],
  Haushalt: [
    'toilettenpapier', 'wc-papier', 'klopapier', 'küchenpapier', 'haushaltspapier', 'servietten', 'alufolie',
    'frischhaltefolie', 'backpapier', 'müllbeutel', 'abfallsack', 'kehrichtsack', 'spülmittel', 'abwaschmittel',
    'geschirrspül', 'tabs', 'waschmittel', 'weichspüler', 'putzmittel', 'reiniger', 'schwamm', 'lappen',
    'batterien', 'glühbirne', 'kerzen', 'streichhölzer', 'feuerzeug', 'tierfutter', 'katzenfutter',
    'hundefutter', 'katzenstreu', 'gefrierbeutel', 'entkalker', 'essigreiniger', 'paper towels', 'detergent',
  ],
};

const fold = (s) => s.toLowerCase().normalize('NFC').trim();

/** Liefert die Abteilung für einen Artikelnamen oder '' wenn nichts passt. */
export function categorize(name) {
  if (!name) return '';
  const text = fold(name);
  if (/^(?:tk\b|tiefkühl|tiefgekühlt|gefroren)/.test(text)) return 'Tiefkühl';
  const words = text.split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  let best = null; // { cat, end, len }
  for (const [cat, list] of Object.entries(KEYWORDS)) {
    for (const raw of list) {
      if (raw.startsWith('=')) {
        const w = raw.slice(1);
        const idx = words.lastIndexOf(w);
        if (idx >= 0) {
          const end = text.lastIndexOf(w) + w.length;
          if (!best || end > best.end || (end === best.end && w.length > best.len)) best = { cat, end, len: w.length };
        }
        continue;
      }
      const pos = text.lastIndexOf(raw);
      if (pos < 0) continue;
      // Ende des Wortes, in dem das Stichwort vorkommt (Pluralendungen usw. gehören dazu)
      let end = pos + raw.length;
      const tail = text.slice(end).match(/^\p{L}{0,3}(?![\p{L}])/u);
      if (tail) end += tail[0].length;
      if (!best || end > best.end || (end === best.end && raw.length > best.len)) best = { cat, end, len: raw.length };
    }
  }
  return best ? best.cat : '';
}

/** Sortierschlüssel einer Abteilung (unbekannte Abteilungen ans Ende, vor "Sonstiges"). */
export function categoryRank(cat) {
  const i = CATEGORIES.indexOf(cat);
  if (i >= 0) return i;
  return cat ? CATEGORIES.length - 1.5 : CATEGORIES.length - 1;
}
