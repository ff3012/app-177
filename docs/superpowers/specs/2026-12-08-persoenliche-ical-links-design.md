# Persönliche iCAL-Links — Design

Stand: 2026-12-08. Status: vom App-Betreiber freigegeben, noch nicht umgesetzt.

## Ziel

Jedes Mitglied kann sich im Profilmenü einen **persönlichen iCAL-Link** erzeugen und in Google Kalender, Apple Kalender oder Outlook
abonnieren. Der Feed zeigt genau die Termine, die das Mitglied auch in der App sieht (inklusive seiner gespeicherten
Sondergruppen-Auswahl und seiner Drohnengruppen-Mitgliedschaft) und aktualisiert sich von selbst, wenn es den Filter ändert.
Ein Admin sieht den Link in der Benutzerverwaltung und kann ihn neu erzeugen. Der Hauptzweck: **ausgetretenen Mitgliedern den
Kalender wieder entziehen**, was mit den bisherigen Organisations-Links nicht ging (siehe unten).

## Hintergrund

- `src/components/calendar/CLAUDE.md` ("Outbound .ics subscribe links"): Die früheren Abo-Links (`Organization.icsToken`, Umgebungsvariable
  `ABSCHNITTS_ICS_TOKEN`) wurden aus der Oberfläche entfernt, weil ein weitergegebener Link unbegrenzt und ohne Anmeldung Lesezugriff
  gab und sich nicht entziehen ließ. Die Routen `kalender/ics/[token]` bleiben unverändert bestehen, damit bereits abonnierte Kalender
  weiterlaufen. Dieses Feature ersetzt sie **nicht**, es ergänzt einen anderen, entziehbaren Weg.
- Die vier "Ebenen"-Schalter (Meine Feuerwehr, Abschnitt-Kalender, Bezirk-weit, Drohnengruppe) sind **nur Zustand im Browser**
  (`useState` in `KalenderWithLayers`) und werden nirgends gespeichert. Gespeichert sind nur `User.ausgeblendeteSondergruppenIds` und
  die Drohnengruppen-Mitgliedschaft. Der Feed enthält deshalb **alle Ebenen**, die das Mitglied sehen darf.

## Daten

`User` bekommt (beide nullable, kein Backfill nötig):

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `icalToken` | `String? @unique` | Zufälliges Geheimnis, 32 Bytes aus `crypto.randomBytes`, base64url. Im Klartext, weil Mitglied und Admin die URL sehen müssen. |
| `icalTokenCreatedAt` | `DateTime?` | Wann erzeugt oder zuletzt neu erzeugt (nur Anzeige). |

Gespeichert wird nur der Token, nicht die URL (die Domain ist konfigurierbar). Die URL ist `${AUTH_URL}/kalender/ics/u/${token}` (`AUTH_URL` ohne Schrägstrich am Ende, wie `lib/email/templates.ts` und
`lib/heimatfeuerwehr/mail-footer.ts` es schon tun).
Migration von Hand (`prisma migrate dev` ist in diesem Projekt tabu), nur zwei `ALTER TABLE ... ADD COLUMN`.

## Feed `GET /kalender/ics/u/[token]`

Neue Route `src/app/(app)/kalender/ics/u/[token]/route.ts`. Der Pfad liegt unter dem bereits öffentlichen Prefix `/kalender/ics`
(`PUBLIC_PATH_PREFIXES` in `src/middleware.ts`), die Middleware braucht keine Änderung. Kein Konflikt mit der bestehenden Route
`kalender/ics/[token]`: sie hat ein Segment nach `ics`, die neue zwei (`u/[token]`).

1. Benutzer per `icalToken` suchen. **Nicht gefunden: 404** (JSON-Fehler wie bei den bestehenden Routen).
2. **`isActive === false`** (deaktiviert, oder Konto gelöscht): HTTP 200 mit einem gültigen, **leeren** Kalender namens
   "APP-17 – Zugang beendet". Grund: bei 404 behalten Google/Apple/Outlook die zuletzt geladenen Termine, ein leerer Feed räumt sie beim
   nächsten Abgleich ab. Reaktivieren stellt den Feed wieder her (der Token bleibt).
3. Sonst: `SessionUser` über `findUserWithRelationsById` + `buildSessionUser` bilden (die einzige Stelle, die diese Rechte berechnet),
   Termine per `buildUserEventsWhere` laden, Sondergruppen-Filter anwenden, mit `buildIcsCalendar` ausgeben
   (Titel `"<Heimatfeuerwehr> – Termine"`, wie in der App der Kalender-Titel).

**Sichtbarkeit** (identisch zu `kalender/page.tsx` und `canViewEvent`):
- `organizationId` = eigene Heimatfeuerwehr, oder
- `isSectionWide` im eigenen Abschnitt (Abschnitt selbst oder Feuerwehr darunter), oder
- `category ALLGEMEIN` und `isDistrictWide`, oder
- nur wenn `canViewDroneModule(user)`: `category DROHNENGRUPPE` mit eigener `droneGroupId` oder `droneGroupId = null` (bezirksweit).

**Sondergruppen-Filter** (identisch zu `KalenderWithLayers`): Ist `ausgeblendeteSondergruppenIds` **leer**, gelten **alle aktiven**
Sondergruppen als ausgeblendet (Opt-in-Standard, `Event.sondergruppeId` gesetzt = nicht im Feed). Ist es nicht leer, werden genau diese
Ids ausgeblendet; neu hinzugekommene Sondergruppen erscheinen. Termine ohne Sondergruppe sind immer enthalten.
Die Logik wird als reine Funktion `isHiddenBySondergruppeFilter` extrahiert und von Test und Route genutzt.

**Zeitraum:** Termine mit `endsAt >= jetzt − 90 Tage` (alle künftigen und die der letzten 90 Tage). Die bestehenden Feeds liefern
alles, bei einem persönlichen Feed über Jahre wäre das unnötig groß.

**Antwort:** `Content-Type: text/calendar; charset=utf-8`, `Cache-Control: no-store`. Aktualisierungshinweis über `ical-generator`
(`ttl`, entspricht `REFRESH-INTERVAL`/`X-PUBLISHED-TTL`, 1 Stunde): `buildIcsCalendar(name, events)` in `src/lib/calendar/ics.ts`
bekommt dafür einen optionalen dritten Parameter `{ ttlSeconds?: number }`, die bestehenden Aufrufer bleiben unverändert. Wie oft die Kalender-App tatsächlich abfragt, entscheidet die
App (Google bis zu etwa einem Tag), das ist keine Eigenschaft des Servers.

**Gemeinsame Funktion:** `src/lib/calendar/user-feed.ts` mit `buildUserEventsWhere(user)`, `isHiddenBySondergruppeFilter(...)` und
`loadUserFeedEvents(userId)`. Die Kalender-Seite wird **nicht** umgebaut (kein Refactor-Risiko), der Parity-Test sichert die
Gleichheit. Der Eintrag in `src/components/calendar/CLAUDE.md`, der die Stellen mit duplizierter Sichtbarkeitsregel auflistet, wird
um diese Stelle ergänzt.

## Mitglied: `/profile/ical`

Profilmenü bekommt den Eintrag "Persönliche iCAL URL" (wie "Konto löschen", `profile-menu.tsx`). Die Seite
`src/app/(app)/profile/ical/` (Server-Page + Client-Formular):

- **Noch kein Token:** kurze Erklärung (zeigt dieselben Termine wie die App, folgt deiner Sondergruppen-Auswahl auf der Kalender-Seite,
  Aktualisierung je nach Kalender-App) und der Knopf **"Erstelle iCAL URL"**.
- **Token vorhanden:** URL im Textfeld, `CopyLinkButton`, `webcal://`-Link ("In Kalender-App öffnen", iPhone/Mac), Datum der Erstellung
  und der Knopf **"Neu generieren"** mit Bestätigungshinweis ("Der bisherige Link funktioniert danach nicht mehr, du musst ihn in deiner
  Kalender-App ersetzen").
- Server Actions `createOwnIcalToken` / `regenerateOwnIcalToken` (gleiche Funktion, setzt immer einen neuen Token). Nur der eigene Benutzer
  (`requireUser`), keine ID vom Client.
- Der Link enthält ein Geheimnis: Hinweis "Nicht weitergeben".

## Admin: Benutzerverwaltung

Im Bearbeiten-Fenster (`UserFormSheet`, Modus Bearbeiten) ein Abschnitt "iCAL-Link": URL sichtbar mit Kopieren-Knopf, Erstelldatum, "Neu
generieren" (legt auch erstmals an). Server Action `regenerateIcalTokenForUser(userId)` prüft `canManageUserRecord(currentUser, target)`
wie `setUserActive`. Dazu ein Hinweistext: "Soll der Kalender bei einem ausgetretenen Mitglied verschwinden, den Benutzer **deaktivieren**
(nicht löschen). Dann ist der Feed leer und die Termine verschwinden bei der nächsten Aktualisierung."
Der Token wird nur an Admins gereicht, die den Benutzer verwalten dürfen (die Benutzerliste lädt ihn nicht für alle Zeilen mit,
nur beim Öffnen des Fensters für diesen einen Benutzer).

## Lebenszyklus

| Ereignis | Wirkung |
| --- | --- |
| Mitglied ändert Sondergruppen-Filter | Wirkt beim nächsten Abruf, nichts zu tun. |
| Mitglied tritt Drohnengruppe bei/aus | Wirkt beim nächsten Abruf (`buildSessionUser`). |
| Admin deaktiviert den Benutzer | Feed wird leer, Termine verschwinden beim Mitglied. Reaktivieren stellt ihn wieder her. |
| Mitglied löscht sein Konto in der App | `anonymize` setzt `isActive=false`, der Token **bleibt** erhalten, der Feed ist leer. |
| Admin klickt "Benutzer löschen" (`deleteUser`) | Zeile weg, Link liefert 404, alte Termine bleiben beim Mitglied stehen. Deshalb der Hinweis in der Admin-Oberfläche. |
| Neu generieren | Alter Link sofort 404. Die Termine bleiben in der Kalender-App des Besitzers stehen, bis er den neuen Link abonniert. |

## Sicherheit

- 256 Bit Zufall, nicht ratbar, deshalb keine Rate-Begrenzung nötig. Kalender-Apps fragen stündlich bis täglich ab.
- Der Token steht im Klartext in der DB (muss sichtbar sein). Das ist dieselbe Schutzklasse wie `Organization.icsToken` und
  `DashboardToken.token`.
- Der Admin sieht das Geheimnis eines Benutzers, den er verwalten darf, und könnte damit dessen Feed abrufen. Das ist von der
  Berechtigung gedeckt (der Admin sieht dieselben Termine ohnehin) und ausdrücklich so gewünscht.
- Die Route setzt keine Cookies und gibt nur Termindaten aus, die das Mitglied auch in der App sieht. Der Token wird nicht geloggt.
- Der Feed enthält ggf. Beschreibungen und Orte. Das ist dieselbe Information wie in der App.

## Nicht enthalten (bewusst)

Speichern der vier Ebenen-Schalter, "zuletzt abgerufen", Entfernen-Knopf (Neu generieren reicht), sofortige Aktualisierung in
der Kalender-App, Umbau der alten Organisations-Feeds, Umbau der Kalender-Seite auf die neue Sichtbarkeitsfunktion.

## Tests

- **Unit:** Token-Erzeugung (Länge, URL-sicher, zwei Aufrufe unterschiedlich), `isHiddenBySondergruppeFilter` (leer = alle aktiven
  ausgeblendet, nicht leer = genau diese, neue Gruppe sichtbar, Termin ohne Sondergruppe), URL-Aufbau inkl. `webcal://`.
- **DB** (nur lokale Datenbank): Feed für aktiven Benutzer (eigene Feuerwehr, Abschnitt-weit, Bezirk-weit, fremde Feuerwehr nicht),
  Drohnengruppe (Mitglied sieht eigene und bezirksweite, Nicht-Mitglied keine, andere Gruppe nicht), Sondergruppe (Opt-in-Standard,
  gesetzte Auswahl, Änderung wirkt beim nächsten Abruf), Zeitraum (92 Tage alter Termin fehlt, 30 Tage alter da), inaktiver Benutzer
  = leerer Kalender mit Status 200, unbekannter Token = 404, Neu generieren macht den alten Token 404, Berechtigungsprüfung der
  Admin-Action (fremder Benutzer außerhalb der eigenen Organisation abgelehnt).
- **Parity-Test:** gleiche Fixture-Daten gegen die Abfrage der Kalender-Seite und `buildUserEventsWhere`, gleiche Termin-Ids.

## Dokumentation

- `src/components/calendar/CLAUDE.md`: Abschnitt "Outbound .ics subscribe links" um den neuen, entziehbaren Weg ergänzen, die Liste
  der Sichtbarkeits-Stellen erweitern.
- `src/app/datenschutz/page.tsx`: ein Satz zum persönlichen Kalender-Link (Geheimnis, nicht weitergeben, entziehbar).
- Root-`CLAUDE.md`: Verweis in der Kalender-Zeile.
