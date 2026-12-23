# iOS-App: vom Repo in den App Store (Anleitung für den Mac)

Die iOS-App ist eine Capacitor-Hülle, die die gehostete Web-App (`https://app-17.bfkdo-stpoelten.at`) lädt (siehe
`capacitor.config.ts`). Alles, was sich auf Windows vorbereiten ließ, ist im Repo erledigt. Dieses Dokument führt durch
den Rest, der einen Mac und dein Apple-Konto braucht.

## Was schon im Repo fertig ist

- Xcode-Projekt `ios/App` mit Bundle-ID `at.bfkdostpoelten.app`, Name **APP-17**, nur iPhone, Mindest-iOS 15.
- App-Icon (1024 × 1024, ohne Transparenz), Startbild, Kamera-/Fotos-Texte, Export-Compliance (`ITSAppUsesNonExemptEncryption = NO`).
- **Push (APNs):** Entitlement `ios/App/App/App.entitlements`, Hintergrundmodus `remote-notification`, Token-Weitergabe im
  `AppDelegate.swift`, Server-Versand in `src/lib/push/apns-client.ts`.
- **Datenschutz-Manifest** `ios/App/App/PrivacyInfo.xcprivacy` (von Apple verlangt).
- **Konto löschen in der App** (Apple-Richtlinie 5.1.1(v)): Profilmenü → „Konto löschen“ (`/profile/konto`).
- Windows-Pfade in `CapApp-SPM/Package.swift` korrigiert (Schritt 4 erzeugt die Datei auf dem Mac ohnehin neu).

## Was du brauchst

| Was | Wofür |
| --- | --- |
| Apple Developer Program (Organisationskonto) | Signieren, TestFlight, Store, Push-Schlüssel |
| Mac mit aktuellem **Xcode** (Mac App Store) | Archivieren und Hochladen. Apple verlangt für neue Uploads jeweils das aktuelle SDK. |
| **Node.js 22 oder neuer** (`node -v`) und Git | `npm ci`, `cap sync` |
| Ein iPhone zum Testen | Push funktioniert **nicht** im Simulator |

> Das Konto ist als **Government Organization** auf die **Freiwillige Feuerwehr Wolfsgraben** beantragt (Körperschaft öffentlichen
> Rechts, § 33 Abs. 2 NÖ Feuerwehrgesetz 2015, keine D-U-N-S-Nummer nötig). Im Store steht die Feuerwehr Wolfsgraben als Anbieter,
> nicht „BFKDO St. Pölten“: Für Name und Wappen des BFKDO vor dem Einreichen eine kurze schriftliche Zustimmung einholen
> (Richtlinie 5.2.1). Die Jahresgebühr (99 USD) kann Behörden bei kostenlosen Apps erlassen werden (Fee Waiver).

---

## Schritt 1: Apple-Developer-Konto einrichten (einmalig, im Browser)

Auf <https://developer.apple.com/account>:

1. **Certificates, Identifiers & Profiles → Identifiers → +** → *App IDs* → *App*:
   - Beschreibung `APP-17`, Bundle ID **explizit** `at.bfkdostpoelten.app`.
   - Unter *Capabilities* **Push Notifications** anhaken. Speichern.
   - (Legt Xcode beim automatischen Signieren auch selbst an, vorher anzulegen schadet nicht.)
2. **Keys → +** → Name `APP-17 Push` → **Apple Push Notifications service (APNs)** anhaken → Continue → Register.
   - **Download der `.p8`-Datei: nur einmal möglich!** Sicher ablegen (nicht ins Repo: `*.p8` ist in der `.gitignore`,
     trotzdem besser außerhalb des Projektordners aufbewahren).
   - Notiere die **Key ID** (10 Zeichen).
3. Notiere deine **Team ID** (oben rechts im Konto → *Membership details*, 10 Zeichen).

## Schritt 2: Server (PROD und DEV) für iOS-Push einrichten

In der `.env` auf dem Hetzner-Server (PROD: `/opt/app-177`, DEV: `/opt/app-177-dev`) ergänzen:

```
APNS_KEY_ID=<Key ID aus Schritt 1>
APNS_TEAM_ID=<Team ID aus Schritt 1>
APNS_KEY_P8=-----BEGIN PRIVATE KEY-----\nMIGT...\n-----END PRIVATE KEY-----
APNS_BUNDLE_ID=at.bfkdostpoelten.app
APNS_ENVIRONMENT=production
```

- `APNS_KEY_P8`: kompletter Inhalt der `.p8`-Datei als **eine** Zeile, Zeilenumbrüche als `\n`.
- `APNS_ENVIRONMENT`: **PROD = `production`** (App Store und TestFlight). **DEV = `sandbox`** (nur für Debug-Builds, die direkt aus
  Xcode auf das Gerät installiert werden).
- Die Variablen stehen bereits in `docker/docker-compose.yml` und `docker/docker-compose.staging.yml`. Danach den Stack neu bauen
  (Befehle: `docker/README.md`, Abschnitt Deployment). Die Datenbank-Migration (`FcmToken.platform`) läuft beim Start von selbst.
- Wichtig: Die Werte **nie** in Chats, Tickets oder Commits einfügen.

## Schritt 3: App in App Store Connect anlegen

<https://appstoreconnect.apple.com> → *Apps → + → Neue App*:

- Plattform iOS, Name **APP-17** (muss weltweit frei sein; falls vergeben, z. B. „APP-17 BFKDO St. Pölten“), Primärsprache Deutsch.
- Bundle-ID `at.bfkdostpoelten.app` aus der Liste wählen, SKU z. B. `app-17`.

## Schritt 4: Auf dem Mac bauen

```bash
git clone https://github.com/ff3012/app-177.git
cd app-177
npm ci
npm run cap:sync:prod
npm run cap:open:ios
```

- **Immer `cap:sync:prod`** für den Store (`cap:sync:dev` zeigt die App auf die DEV-Domain).
- Beim ersten Öffnen lädt Xcode die Swift-Pakete (Fußzeile „Resolving Packages“). Bei Fehlern wie „Missing package product“:
  *File → Packages → Reset Package Caches*, danach *Resolve Package Versions*.

In Xcode (Projekt **App** → Target **App**):

1. **Signing & Capabilities**: *Automatically manage signing* an, **Team** = dein Konto auswählen.
2. Prüfen, dass **Push Notifications** als Capability erscheint. Falls nicht: *+ Capability → Push Notifications*.
   (Die Entitlements-Datei ist schon verknüpft, der Eintrag `aps-environment` steht auf `development`: Xcode setzt ihn beim Archivieren
   für den Store selbst auf `production`.)
3. **General**: *Version* `1.0`, *Build* `1`. Für jeden weiteren Upload **muss der Build um 1 steigen** (Apple lehnt gleiche Build-Nummern ab).
4. Oben als Ziel **Any iOS Device (arm64)** wählen.
5. *Product → Archive*. Danach öffnet sich der Organizer.
6. *Distribute App → App Store Connect → Distribute* (Upload). Dauert einige Minuten.
7. In App Store Connect unter *TestFlight* erscheint der Build nach der Verarbeitung (E-Mail von Apple). Beim Hinweis auf
   „Fehlende Compliance“ → *Keine der oben genannten Algorithmen* (steht schon in der Info.plist, wird meist nicht gefragt).

## Schritt 5: Mit TestFlight auf dem iPhone testen (Pflicht vor der Einreichung)

Auf dem iPhone die TestFlight-App installieren, dich als internen Tester einladen und den Build öffnen. Prüfliste:

- [ ] App startet, Startbild verschwindet nach wenigen Sekunden, Anmeldung mit E-Mail und Passwort funktioniert.
- [ ] Kalender, Meine Feuerwehr, News öffnen sich. Kein weißer Bildschirm, Flugmodus an/aus → Fehlerseite oder „Neu laden“, danach geht es weiter.
- [ ] **Foto-Upload:** Kamera und Mediathek fragen nach Erlaubnis und liefern Bilder.
- [ ] **Push:** Profilmenü → Push-Benachrichtigungen einschalten → iOS fragt nach Erlaubnis. Dann als Admin eine News senden
      (oder einen Termin „Push jetzt senden“): Das iPhone erhält die Nachricht, bei **gesperrtem Gerät** und bei **geöffneter App**
      (dort erscheint ein Hinweis in der App). Ein Tipp auf die Nachricht öffnet die richtige Seite (`/news/...`).
- [ ] Abmelden und wieder anmelden, Push funktioniert weiter (und nach dem Abmelden kommt keine Push-Nachricht mehr an).
- [ ] **Konto löschen** mit einem **Testkonto** (nicht mit deinem echten!): Passwort eingeben, Haken setzen, löschen → du wirst abgemeldet,
      eine erneute Anmeldung mit dem Konto ist nicht mehr möglich.
- [ ] iPad (falls vorhanden): Die iPhone-App startet dort im Kompatibilitätsmodus und ist bedienbar (Apple prüft das manchmal).

Funktioniert Push nicht, siehe *Fehlersuche* unten.

## Schritt 6: Store-Eintrag ausfüllen (App Store Connect → App → Version 1.0)

| Feld | Wert |
| --- | --- |
| Name | APP-17 |
| Untertitel, Werbetext, Beschreibung, Suchbegriffe | Fertig zum Kopieren in [app-store-texte.md](app-store-texte.md) |
| Datenschutz-URL | `https://app-17.bfkdo-stpoelten.at/datenschutz` |
| Support-URL | z. B. `https://bfkdo-stpoelten.at/` oder eine Kontaktseite |
| Kategorie | Primär *Produktivität*, sekundär *Dienstprogramme* |
| Altersfreigabe | 4+ (keine anstößigen Inhalte) im Fragebogen alle „Nein“ |
| Screenshots | Fertig in [app-store-screenshots/iphone-6.9](app-store-screenshots/iphone-6.9/). Für neue Bilder gilt: iPhone 6.9″ (1320 × 2868), ohne Transparenzkanal und ohne echte Mitgliedernamen. iPad-Bilder sind nicht nötig, weil die App nur für iPhone eingestellt ist (`TARGETED_DEVICE_FAMILY = 1`). Mindestens 3, aus dem TestFlight-Build/Simulator (im Simulator: `Cmd+S`). |

**Datenschutz-Fragebogen („App-Datenschutz“)**: muss zur `PrivacyInfo.xcprivacy` passen. Alles „Mit dem Nutzer verknüpft“, „Nicht für Tracking“,
Zweck „App-Funktionalität“:
Name, E-Mail-Adresse, Telefonnummer, Fotos oder Videos, Geräte-ID (Push-Token). „Tracking“: Nein. Vergleiche das mit `/datenschutz`;
kommt später eine Funktion mit weiteren Daten dazu (z. B. Standort), müssen beide Stellen ergänzt werden.

**App-Review-Informationen** (der wichtigste Punkt für die Annahme):

- **Anmeldeinformationen:** Ein Testkonto **auf PROD** (die App spricht mit der Produktivseite). Lege es vorher in der Benutzerverwaltung an,
  mit einer harmlosen Heimatfeuerwehr und ohne Admin-Rechte. Benutzername und Passwort eintragen. Ohne Testzugang wird die Einreichung abgelehnt.
- **Hinweise für die Prüfer** (englisch einfügen):

  > APP-17 is the internal member app of the volunteer fire departments of district 17 (St. Pölten, Austria): event calendar, vehicle
  > reservations, activity and exercise reports, respiratory protection (SCBA) records, news with push notifications and the
  > drone group's flight log. It is used by real members of a public emergency organisation; accounts are approved by the fire
  > department's administrators. Please sign in with the demo account above. Account deletion is available in the app under
  > profile menu → "Konto löschen" (Delete account). The app is a native shell around our hosted web application and uses native push
  > notifications (APNs) and the camera/photo library for photo upload.

- Kontakt: Name, Telefon, E-Mail (für Rückfragen des Prüfers, erreichbar sein).

Danach *Build auswählen* (den hochgeladenen), *Zur Prüfung einreichen*. Die Prüfung dauert meist 1 bis 2 Tage.

## Wenn Apple ablehnt

- **4.2 „Minimum Functionality“** (nur eine Webseite in einer App): Antwort mit dem echten Nutzen (Kalender, Reservierungs-Freigaben,
  Berichte, Push, Kamera-Upload, Konto/Login für eine reale Organisation). Siehe Rollout-Design, Abschnitt am Ende.
- **5.1.1 (v) Konto löschen**: ist umgesetzt, in der Antwort den Weg nennen (Profilmenü → Konto löschen).
- **2.1 Zugang nicht möglich**: Testkonto prüfen (aktiv, Passwort stimmt, PROD erreichbar).
- Antworten im Resolution Center von App Store Connect. Eine neue Datei hochladen ist nur bei Code-Änderungen nötig, bei reinen
  Server-Änderungen reicht die Antwort.

## Updates

- **Änderungen an der Web-App** (fast alles) brauchen **keinen** neuen App-Store-Build, sie wirken sofort über die Live-URL.
- Ein neuer Build ist nur nötig bei Änderungen in `ios/`, `capacitor.config.ts` oder an Capacitor-Plugins: Build-Nummer erhöhen,
  `npm run cap:sync:prod`, archivieren, hochladen.

## Fehlersuche

| Problem | Ursache und Lösung |
| --- | --- |
| Push kommt nicht an | 1. `APNS_*` auf dem Server gesetzt und Stack neu gestartet? 2. `APNS_ENVIRONMENT` passt zum Build? TestFlight/App Store = `production`, aus Xcode installiert = `sandbox`. Ein falscher Wert gibt `BadDeviceToken` in den Server-Logs (der Token wird dann gelöscht, in der App Push aus- und wieder einschalten). 3. Push in den iOS-Einstellungen für APP-17 erlaubt? 4. Nicht im Simulator testen. |
| Server-Log „iOS-Push ist nicht konfiguriert“ | `APNS_KEY_ID`/`APNS_TEAM_ID`/`APNS_KEY_P8`/`APNS_BUNDLE_ID` fehlt in `.env` oder wurde nach dem Eintragen nicht neu gestartet. |
| Server-Log `403 ExpiredProviderToken`/`InvalidProviderToken` | Key ID, Team ID oder `.p8` passen nicht zusammen oder `\n` im Schlüssel fehlt. |
| Xcode: „Signing requires a development team“ | Schritt 4.1: Team wählen. |
| Xcode: „Missing package product“ / Pfadfehler | `npm ci` und `npm run cap:sync:prod` im Projektordner erneut ausführen (erzeugt `Package.swift` neu), dann *File → Packages → Reset Package Caches*. |
| Upload: „Invalid Binary / Missing Privacy Manifest“ | `ios/App/App/PrivacyInfo.xcprivacy` muss im Target **App** unter *Build Phases → Copy Bundle Resources* stehen (ist eingetragen). |
| Build-Nummer wird abgelehnt | In Xcode *Build* erhöhen (nicht die Version). |
