# Einkaufsliste

Geteilte Einkaufsliste fürs Handy (installierbare Web-App). Mehrere Leute bearbeiten dieselbe Liste,
Änderungen erscheinen bei allen sofort. Listen lassen sich aus fast beliebigem Text übernehmen.

## Was die App kann

- **Gemeinsame Listen mit Live-Sync:** Einladungscode oder Link schicken, fertig. Kein Konto, kein Passwort.
- **Mehrere Listen** (z. B. "Wocheneinkauf", "Grillfest"), umbenennen, verlassen.
- **Import aus Text** mit Vorschau, in der du Zeilen abwählen und korrigieren kannst. Erkannt werden:
  - WhatsApp-Exporte und kopierte Chats (Zeitstempel, Namen, "Medien ausgeschlossen" fallen weg)
  - Aufzählungen mit `-`, `*`, `•`, `1.`, `a)`, Kästchen `[ ]`, `☐`, abgehakte `[x]`, `✅`, `~~durchgestrichen~~`
    (abgehakte sind in der Vorschau abgewählt)
  - mehrere Artikel pro Zeile: `Milch, Eier, Brot` (das Komma in `1,5 l` bleibt erhalten)
  - Mengen vorne oder hinten: `2x Milch`, `Milch x2`, `Mehl 500g`, `Milch - 2 Liter`, `eine Gurke`,
    `ein paar Äpfel`, `½ TL Salz`, `1 1/2 EL Öl`, `2-3 Zweige Thymian`, `ca. 50 g Parmesan`
  - Notizen: `Butter (laktosefrei)`, `1 Zwiebel, fein gehackt`
  - Rezepttext: "Zutaten für 4 Personen" wird als Portionenzahl erkannt, die Anleitung danach ignoriert
  - Textdateien (.txt, .csv, .md)
- **Rezept-Links:** Link einfügen, die App holt die Zutaten von der Seite. Portionen lassen sich umrechnen.
- **Screenshots und Fotos** (z. B. von Instagram-Rezepten): Bild wählen, einfügen (Cmd+V) oder ins Textfeld ziehen.
  Der Text wird direkt auf dem Gerät erkannt (Tesseract.js), das Bild wird nicht hochgeladen. Benutzernamen,
  "Gefällt … Mal", Hashtags und die Anleitung werden herausgefiltert. Mehrere Bilder auf einmal gehen auch.
- **Teilen aus anderen Apps** (Android): In WhatsApp oder Chrome auf "Teilen" → "Einkauf" tippen.
- **Zusammenführen:** `2 l Milch` + `1 l Milch` = `3 l Milch`, `500 g` + `1 kg` = `1,5 kg`.
- **Sortiert nach Abteilungen** in der Reihenfolge eines typischen Ladens (Obst & Gemüse zuerst).
- **Als Text weitergeben**, z. B. an jemanden ohne die App.

## Ehrliche Grenzen

- **Texterkennung in Bildern** klappt gut bei Screenshots von normalem Text (z. B. Bildunterschriften), schlecht bei
  Text auf Fotos, verspielten Schriften und Handschrift. Darum immer die Vorschau prüfen. Beim ersten Gebrauch lädt
  die App einmalig etwa 3 bis 5 MB (Erkennungs-Software und deutsche Sprachdaten), danach geht es auch offline.
- **Instagram-Links** werden nicht unterstützt: Instagram sperrt automatische Abrufe und verbietet sie in den
  Nutzungsbedingungen. Stattdessen einen Screenshot machen. Rezepte, die nur im Video gesprochen werden, erfasst die App nicht.
- **Rezept-Links** funktionieren nur bei Seiten, die ihre Zutaten maschinenlesbar anbieten (schema.org/Recipe).
  Das tun die meisten grossen Rezeptseiten, aber nicht alle. Sonst: Zutaten auf der Seite markieren, kopieren, als Text einfügen.
- **Der Text-Parser arbeitet mit Regeln, nicht mit KI.** Sehr freie Formulierungen ("und für Samstag noch was zum
  Grillen") erkennt er nicht sinnvoll. Deshalb gibt es die Vorschau vor dem Übernehmen.
- **Offline:** Die zuletzt geladene Liste bleibt sichtbar, Änderungen gehen im geteilten Modus aber erst wieder mit Internet.
- **Teilen aus anderen Apps** ("Share Target") unterstützt nur Android mit installierter App, nicht iPhone.
  Auf dem iPhone: Text kopieren und im Import einfügen.
- **Zugang hängt am Gerät:** Die Anmeldung ist anonym und im Browser gespeichert. Wer die Browserdaten löscht,
  tritt mit dem Code einfach neu bei.
- **Wer den Code kennt, hat Zugriff.** Code nur an Leute schicken, die die Liste sehen sollen. Falls er in falsche
  Hände gerät: "Neuen Code erzeugen" im Teilen-Dialog.

## Einrichtung

Ohne Einrichtung läuft die App sofort, speichert aber **nur auf dem eigenen Gerät**. Für das Teilen braucht es
einmalig ein kostenloses Supabase-Projekt (Datenbank mit Echtzeit-Updates). Aufwand etwa 15 Minuten.

### 1. Supabase-Projekt anlegen

1. Auf [supabase.com](https://supabase.com) registrieren und ein neues Projekt anlegen (Region z. B. Frankfurt oder Zürich).
2. Im Dashboard **SQL Editor** öffnen, den Inhalt von [`supabase/schema.sql`](supabase/schema.sql) einfügen, **Run**.
3. Unter **Authentication → Sign In / Providers** die Option **Allow anonymous sign-ins** einschalten.
   (Die Menübezeichnungen ändern sich bei Supabase gelegentlich; gesucht ist die Einstellung "anonymous sign-ins".)
4. Unter **Project Settings → API** (bzw. **API Keys**) die **Project URL** und den **anon**- bzw.
   **publishable**-Schlüssel kopieren und in [`js/config.js`](js/config.js) eintragen.
   Niemals den `service_role`- oder `secret`-Schlüssel verwenden.

### 2. Rezept-Import aktivieren (optional)

Dafür muss die Funktion `recipe` in dein Projekt hochgeladen werden.

**Ohne Programme, im Dashboard:** Unter **Edge Functions** eine neue Funktion über den Editor anlegen, Name genau
`recipe`, und den ganzen Inhalt von [`supabase/functions/recipe/standalone.ts`](supabase/functions/recipe/standalone.ts)
einfügen. Diese Datei wird aus `extract.js` und `handler.js` erzeugt (`npm run build:function`).

**Mit der Supabase-Kommandozeile** auf deinem Computer (braucht Node.js):

```bash
npx supabase login
npx supabase functions deploy recipe --project-ref DEINE_PROJEKT_ID
```

Die Projekt-ID ist der Teil vor `.supabase.co` in deiner Project URL.

### 3. Veröffentlichen mit GitHub Pages

1. Auf GitHub unter **Settings → Pages** als Quelle den Branch `main` und den Ordner `/` wählen.
2. Hinweis: Mit einem kostenlosen GitHub-Konto funktioniert Pages nur für **öffentliche** Repositories.
   Das ist hier unproblematisch, weil im Code keine Geheimnisse stehen (der anon-Schlüssel ist für den Browser
   gedacht; die Daten schützen die Regeln in der Datenbank).
3. Nach ein bis zwei Minuten ist die App unter `https://<dein-name>.github.io/einkaufsliste/` erreichbar.
   Auf dem Handy öffnen und "Zum Home-Bildschirm hinzufügen".

### Gut zu wissen zu Supabase (Stand meines Wissens, bitte selbst prüfen)

- Kostenlose Projekte werden nach etwa einer Woche ohne Nutzung pausiert und müssen im Dashboard wieder
  gestartet werden. Bei regelmässiger Nutzung passiert das nicht.
- Gegen massenhaftes Anlegen anonymer Konten durch Fremde kann man in Supabase ein CAPTCHA aktivieren.
  Für eine Familien-App meist unnötig.

## Farbe des Jahres

Die Hauptfarbe folgt der Pantone Color of the Year, derzeit 2027 "Aqua Splash" (PANTONE 14-4812). Pantone veröffentlicht keinen offiziellen Hex-Wert, `#85ced1` ist eine Annäherung.

Wechsel auf eine neue Jahresfarbe (jeweils nach der Bekanntgabe Anfang Dezember):

1. In `css/style.css` oben `--brand`, `--on-brand`, `--accent` und `--accent-soft` anpassen, im Dunkelmodus `--accent`.
2. Kontrast prüfen: Text auf `--brand` und `--accent` auf Weiss mind. 4.5:1 (WCAG AA). Helle Jahresfarben brauchen dunklen Text, dunkle Jahresfarben hellen.
3. `theme-color` in `index.html` und `theme_color` in `manifest.webmanifest` setzen.
4. `icons/icon.svg` umfärben und die PNG-Icons neu erzeugen.
5. `VERSION` in `sw.js` erhöhen.

## Für Entwickler

```bash
npm test        # Tests für Parser, Zusammenführen und Rezept-Funktion (Node 20+)
npm start       # lokaler Server auf http://localhost:8080
```

Aufbau:

| Datei | Zweck |
|---|---|
| `js/parse.js` | Text → Artikel (Mengen, Einheiten, Notizen, WhatsApp, Aufzählungen) |
| `js/categories.js` | Artikel → Abteilung, Reihenfolge im Laden |
| `js/merge.js` | Zusammenführen mit bestehenden Artikeln |
| `js/ocr.js` | Texterkennung in Bildern, im Browser (Tesseract.js vom CDN) |
| `js/store-local.js` / `js/store-cloud.js` | Speicher auf dem Gerät bzw. in Supabase mit Live-Sync |
| `js/app.js` | Oberfläche |
| `supabase/schema.sql` | Tabellen, Zugriffsregeln, Beitritt per Code |
| `supabase/functions/recipe/` | Lädt Rezeptseiten und liest die Zutaten (mit Schutz vor Zugriffen auf interne Netze) |

Bei Änderungen an App-Dateien `VERSION` in `sw.js` erhöhen, sonst sehen installierte Apps die alte Version.
