# Dashboard Feuerwehrhaus V2: Schwarzes Brett, Diensteinteilung, kompakte Termine

Stand: 2026-12-08. Grundlage: Brief "Dashboard Feuerwehrhaus V2" (Claude Design) und das Dashboard-Mockup
`Dashboard Feuerwehrhaus.dc.html` (aus den exportierten HTML-Dateien ausgelesen, Maße stimmen mit dem Brief überein).
Das Verwaltungs-Mockup `Heimatfeuerwehr Funktionen.dc.html` lag nicht vor: die Verwaltungsoberfläche folgt dem Brief
und dem bestehenden `FeatureToggleRow`-Muster.

## 1. Ziel und Umfang

Zwei je Feuerwehr schaltbare Module für die **linke Spalte** des Dashboards `/dashboard/[token]`, gepflegt in
`/admin/heimatfeuerwehr`, dazu kompaktere Termin-Zeilen.

| Drin | Nicht drin |
|---|---|
| Schalter "Schwarzes Brett Dashboard" + Editor | Bilder, Links, Farben, Tabellen im Brett |
| Schalter "Diensteinteilung Dashboard" + Monatsfelder | Diensteinteilung als Auswahl aus Benutzern |
| Kompakte Termin-Zeile in allen drei Layout-Fällen | Weitere Dienste außer den zwei genannten |
| Anzeige beider Module auf dem Dashboard | Anzeige in der Mitglieder-App |
| | Versionsverlauf des Bretts |

Beide Module: pro Feuerwehr, Default **aus**. Abschalten ändert nur das Flag, Inhalte bleiben gespeichert.

## 2. Abweichungen vom Brief (begründet)

1. **Kein `generateHTML` + `sanitize-html`.** Das Brett-JSON wird von einem eigenen kleinen Renderer in React-Elemente
   übersetzt, der nur die erlaubten Knoten kennt. Kein `dangerouslySetInnerHTML`, kein HTML-String. Auf einer öffentlichen
   Seite sicherer, zwei Abhängigkeiten weniger; die Abnahme "kein `<script>`/`<img>`/`<a>`/`style` im Dashboard-HTML"
   gilt dadurch konstruktiv. Neue Abhängigkeiten nur für den Editor: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`.
2. **Modellnamen der Codebasis.** `Organization` statt `FireDepartment`, `getOrganizationFeatures()` statt `getFeatures()`.
3. **Namens-Snapshot statt Fremdschlüssel:** `bulletinUpdatedByName String?` statt `bulletinUpdatedById` (wie
   `featuresUpdatedByName`; angezeigt wird nur der Name). `MonthlyDuty` bekommt kein `updatedById` (wird nirgends angezeigt).
4. **Kompakte Termin-Zeile gilt für alle Wehren.** "Bestandswehren sehen unverändert dasselbe Dashboard" (Layout bei
   beiden Modulen aus) und "kompakte Zeile in allen Fällen" werden so gelesen: gleiches Layout, aber kleinere Zeilen, in die
   mehr Termine passen. **Der Datumsblock bleibt unverändert** wie heute implementiert (Entscheidung des Nutzers, 2026-12-08):
   Tag, Wochentag und Monatskürzel, Breite 74px, Tag 40px. Das Mockup zeigt dort nur Tag + Wochentag; das wird bewusst nicht
   übernommen. Folge: der Datumsblock (drei Zeilen) bestimmt die Zeilenhöhe, die Zeile wird dadurch weniger kompakt als im
   Mockup; kompakter werden nur Padding, Abstände, Titel/Ort/Uhrzeit.

## 3. Datenmodell (eine additive Migration)

`Organization`:
- `featureBulletinBoard Boolean @default(false)`, `featureMonthlyDuties Boolean @default(false)`
- `bulletinBoard Json?` (Tiptap-Dokument), `bulletinUpdatedAt DateTime?`, `bulletinUpdatedByName String?`
- Relation `monthlyDuties MonthlyDuty[]`

Neu `MonthlyDuty`: `id cuid`, `organizationId` (FK, `onDelete: Cascade`), `month String` ("YYYY-MM", Europe/Vienna),
`vehicleCleaning String? @db.VarChar(80)`, `socialEvening String? @db.VarChar(80)`, `updatedAt @updatedAt`,
`@@unique([organizationId, month])`.

- Leere Strings werden vor dem Speichern getrimmt und zu `null` normalisiert.
- Die Schalter-Zeitstempel/-Namen (`featuresUpdatedAt/ByName`) werden von den zwei neuen Schaltern mitgeführt.
- Migration von Hand schreiben (kein `migrate dev`), lokal mit `db:deploy` anwenden, mit `migrate diff` gegen das
  Schema prüfen. Rein additiv, läuft beim Container-Start.
- `getOrganizationFeatures()` liefert zusätzlich `bulletinBoard` und `monthlyDuties`. Seiten, die die Organisation ohnehin
  laden, ergänzen ihr `select` (wie bei Atemschutz/Facebook).

## 4. Gemeinsame Logik (`src/lib/dashboard/`, rein, mit Unit-Tests)

- `currentMonthVienna(now = new Date())` und `allowedDutyMonths(now)`: `Intl` mit explizitem `Europe/Vienna`, nicht von
  der Prozess-Zeitzone abhängig. Fenster = aktueller Monat + 2 Folgemonate. Tests: Monatswechsel um Mitternacht
  Vienna (auch bei UTC-Vortag), Jahreswechsel, Sommerzeit-Umstellung.
- `monthLabelAt(month)`: "Dezember 2026", österreichische Namen ("Jänner").
- **Brett-Dokument** (`bulletin-doc.ts`): zod-Schema, das nur `doc`, `paragraph`, `heading` (nur `level: 3`),
  `bulletList`, `listItem` und `text` mit den Marks `bold`/`italic` zulässt; unbekannte Knoten oder Marks sind ein Fehler.
  `countBulletinChars(doc)` zählt die Zeichen aller Textknoten (ohne Formatierung/Trenner) und wird von Editor und
  Server benutzt, damit die Zähler nie auseinanderlaufen. `isBulletinEmpty(doc)` (kein Text nach trim).
  Grenze 600 Zeichen. Tests: erlaubte Struktur, jeder verbotene Knoten/Mark, Zählung, Leerdokument.
- **Renderer** (`bulletin-render.tsx`): geht das (bereits validierte) Dokument durch und erzeugt `h3`, `p`, `ul`, `li`,
  `strong`, `em`. Unbekannte Knoten werden **ignoriert** (zweite Schutzschicht, falls ein Altbestand je abweicht),
  nie als HTML ausgegeben. Test: ein manipuliertes Dokument mit `script`/`image`/Link-Mark erzeugt keines dieser Elemente.

## 5. Verwaltung `/admin/heimatfeuerwehr`

Zwei neue `FeatureToggleRow` in `FunktionenCard`, unter "Facebook-Integration Dashboard" (Typ der Prop `feature`
erweitert um `BULLETIN_BOARD | MONTHLY_DUTIES`). `setOrganizationFeature` wird erweitert; Berechtigung wie bisher
`canManageHeimatfeuerwehrFor`, in der Action geprüft. Ein→Aus fragt per `AlertDialog` ("Das Schwarze Brett verschwindet
vom Dashboard im Feuerwehrhaus. Der Text bleibt gespeichert." / sinngemäß für die Diensteinteilung), Aus→Ein sofort.
Die Schalter erscheinen wie die übrigen Funktionsschalter für jede Organisation (kein Typ-Filter).

Ist ein Modul an, steht der Bearbeitungsbereich direkt unter seiner Zeile (zugeklappt/nicht gerendert bei "aus").

### 5.1 Schwarzes Brett (Editor)
- Tiptap `StarterKit`, begrenzt auf Fett, Kursiv, Überschrift (nur `h3`), Aufzählung, Absatz; alles andere abgeschaltet.
  `immediatelyRender: false` (App Router). Toolbar mit `B`, `I`, `H`, `•≡` (`aria-label`, `aria-pressed`), Zähler "n / 600".
- Paste-Filter über `transformPastedHTML` auf die erlaubten Elemente. Über 600 Zeichen: Zähler rot, Speichern gesperrt.
- Fuß: "Zuletzt geändert TT.MM.JJJJ durch {Name}", `Leeren` (mit Rückfrage), `Speichern`. Datenschutz-Hinweis unter dem Feld
  ("Wird öffentlich im Feuerwehrhaus angezeigt, keine Telefonnummern oder Gesundheitsdaten eintragen.").
- Speichern nur per Button; ungespeicherte Änderungen lösen beim Verlassen eine Rückfrage aus (`beforeunload`).
- Server Action `saveBulletinBoard({ organizationId, doc })`: Berechtigung prüfen, mit dem Schema validieren, Zeichen
  serverseitig neu zählen, Dokument + `bulletinUpdatedAt/ByName` speichern. `doc = null` bedeutet Leeren.

### 5.2 Diensteinteilung
- Monats-Chips (aktueller + 2 Folgemonate, aktiver Chip schwarz), je Monat zwei Felder à 80 Zeichen
  ("Verantwortlich Fahrzeugreinigung", "Verantwortlich Kameradschaftsabend"), Hinweistext laut Brief, `Speichern` je Monat.
  Chip-Wechsel mit ungespeicherten Änderungen: Rückfrage.
- Server Action `saveMonthlyDuty({ organizationId, month, vehicleCleaning, socialEvening })`: Berechtigung prüfen,
  `month` gegen `allowedDutyMonths` prüfen (sonst Fehler), Längen prüfen, trimmen, `upsert` auf `[organizationId, month]`.
- Die Seite lädt die bis zu 3 Monatszeilen der gewählten Feuerwehr; nur die Felder des Dashboard-Monats sind relevant.

## 6. Dashboard `/dashboard/[token]` (nur Spalte 1)

### 6.1 Drei Layout-Fälle
"Aktiv" = Schalter an **und** Inhalt vorhanden (Brett: Text nach trim; Diensteinteilung: mindestens ein Feld im
aktuellen Monat). Sonst verhält sich das Modul wie "aus". Die Seite lädt zusätzlich die Brett-/Dienst-Daten parallel zu den
bestehenden Abfragen; keine Server Action auf der Dashboard-Route.

| Aktiv | Kommende Termine | Darunter |
|---|---|---|
| keins | höhenabhängig 4–10 (`HeightFittedList`, unverändert), füllen die Spalte | nichts |
| nur Diensteinteilung | höhenabhängig 4–10, füllen den Rest | Diensteinteilung, eigene Höhe |
| Schwarzes Brett (mit/ohne Diensteinteilung) | **max. 5** | Brett nimmt die Resthöhe, dann Diensteinteilung |

`getDashboardEvents` bleibt unverändert (liefert bis 10); bei aktivem Brett kürzt die Seite (Server Component) die Liste
serverseitig auf die ersten 5.

**Kleine Auflösungen (1366×768):** Im Brett-Fall sitzen die Termine in einem Wrapper `flex: 0 1 auto; min-height: 0`
und werden weiterhin durch `HeightFittedList` (min 3, max 5) gemessen; die Brett-Karte hat eine Mindesthöhe
(`clamp(110px, 12vh, 260px)`). So geben die Termine bei Platzmangel Zeilen ab, statt das Brett auf null zu drücken.
Wird auf DEV geprüft; falls nötig nachgeschärft.

### 6.2 Kompakte Termin-Zeile (alle Fälle)
Maße laut Brief/Mockup, fluid per `clamp()`: Zeilen-Padding `clamp(8px,.6vw,16px) clamp(14px,.95vw,24px)`, Zeilenabstand
`clamp(6px,.42vw,12px)`, Titel `clamp(18px,1.1vw,28px)` 600 einzeilig mit Ellipse, Ort
`clamp(14px,.85vw,21px)` einzeilig mit Ellipse, Uhrzeit `clamp(18px,1.15vw,29px)` 600 plus "bis HH:MM"/"ganztags" 14px,
Farbstreifen 5px nach Kategorie wie bisher. **Der Datumsblock bleibt wie heute** (siehe §2 Punkt 4), also nicht auf die
Mockup-Werte (Breite `clamp(44px,2.8vw,70px)`, nur Tag + Wochentag) umgestellt. Falls die Zeilen auf DEV dadurch zu hoch
sind (weniger Termine, Brett zu klein), ist das der erste Stellhebel; dann entscheidet der Nutzer. Der Gap-Wert in `HeightFittedList` wird bereits aus dem Computed Style gelesen;
die Liste bekommt den neuen Abstand über die Klasse des Containers (der Wert dort wird fluid statt `gap-[11px]`).
Nirgends Text unter 14px.

### 6.3 Schwarzes Brett
Kopfzeile außerhalb der Karte: "SCHWARZES BRETT" links (Abschnittslabel), "geändert TT.MM. · {Name}" rechts. Karte
`#1c1c1e`, Radius 12px, Padding `clamp(16px,1.25vw,30px)`; `h3` weiß `clamp(18px,1.15vw,28px)` 700, Text/Listen `#e5e5ea`
`clamp(15px,.95vw,23px)`/1.45, `strong` weiß. `overflow: hidden`, unten 36px Verlauf in Kartenfarbe, kein Scrollen, keine
Laufschrift. Dargestellt über den Renderer aus §4.

### 6.4 Diensteinteilung
Kopfzeile "DIENSTEINTEILUNG" links, Monatsname + Jahr rechts. Zwei weiße Kacheln
(`grid-template-columns: repeat(2, minmax(0,1fr))`), oben 4px Linie `#1c1c1e`, Label 14px Versalien `#6c6c70`, Inhalt
`clamp(17px,1.05vw,26px)` 600, höchstens 2 Zeilen dann Ellipse. Leeres Feld: Kachel entfällt, die andere nimmt die volle
Breite; beide leer: Block entfällt. Monat = `currentMonthVienna()`, serverseitig; der 5-Minuten-Reload des Dashboards
erledigt den Monatswechsel.

## 7. Sicherheit und Datenschutz

- Dashboard ist öffentlich (Token); es gibt keine HTML-Ausgabe aus Nutzerdaten, nur React-Text (§2, §4).
- Jede Server Action prüft Berechtigung (`canManageHeimatfeuerwehrFor`) und validiert serverseitig neu, unabhängig vom UI.
- Kein Autosave: halbfertige Sätze erscheinen nie auf der öffentlichen Anzeige.
- Hinweis im Editor und bei den Monatsfeldern, dass der Inhalt öffentlich im Feuerwehrhaus steht.

## 8. Tests und Prüfung

- Unit (vitest): `currentMonthVienna`/`allowedDutyMonths`, Brett-Schema, Zeichenzählung, Renderer-Allowlist.
- DB-Tests (nur lokale DB): `saveMonthlyDuty` (Upsert, Fenster, Berechtigung), `saveBulletinBoard` (über 600 abgelehnt,
  Fremd-Organisation abgelehnt, Leeren), `setOrganizationFeature` für die neuen Schalter, Daten bleiben nach Abschalten.
- `tsc`, `npm run build`, Dashboard serverseitig gerendert für die drei Fälle (HTML enthält keine verbotenen Elemente).
- **Nicht lokal prüfbar** (Hydration fehlt im Browser-Werkzeug): Editor-Bedienung, Schalter-Dialoge, Chip-Rückfragen, die
  vier Auflösungen 1366×768 / 1920×1080 / 2560×1440 / 3840×2160 in den drei Fällen. Diese Prüfung läuft auf DEV.

## 9. Rollout

- Migration additiv, kein Backup zwingend; trotzdem vor PROD wie üblich (`backup.sh`) möglich.
- Keine neue Umgebungsvariable, keine Cron-/Compose-Änderung. Nach dem Deploy sind beide Module aus, bis ein Admin sie schaltet.
- Dokumentation: `src/app/dashboard/CLAUDE.md` (Dashboard V2) und `src/app/(app)/meine-feuerwehr/CLAUDE.md`
  (Funktionsschalter-Abschnitt) um die neuen Module ergänzen.

## 10. Offene Punkte

- Verwaltungs-Mockup fehlt (siehe oben); Feinheiten werden auf DEV abgeglichen.
- Verhalten des Brett-Falls bei 1366×768 (§6.1) ist ein Entwurf und wird auf DEV bestätigt.
