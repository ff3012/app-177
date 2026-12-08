# Persönliche iCAL-Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Jedes Mitglied kann im Profilmenü einen persönlichen, widerrufbaren iCAL-Abo-Link erzeugen, der seine Termine laut Kalender-Filter und Drohnengruppen-Mitgliedschaft liefert; Admins sehen/erneuern den Link in der Benutzerverwaltung, damit ausgetretenen Mitgliedern der Kalender entzogen werden kann.

**Architecture:** Neue Spalten `User.icalToken` (unique, Klartext, 256 Bit base64url) + `icalTokenCreatedAt`. Neue öffentliche Route `GET /kalender/ics/u/[token]` (Token = Authentifizierung, wie die bestehenden Feeds) baut den Termin-Query serverseitig aus dem Live-Zustand des Benutzers (`findUserWithRelationsById` + `buildSessionUser`), spiegelt dabei exakt den Query/Filter von `kalender/page.tsx` und liefert für inaktive Benutzer einen gültigen, leeren Kalender (Kalender-Apps räumen dann ihre Einträge), für unbekannte Token 404. Mitglied: Seite `/profile/ical`. Admin: Abschnitt "iCAL-Link" im `UserFormSheet`, Zugriff über eine `...As(currentUser, targetId)`-Funktion nach dem Muster von `revokeAllConnectionsAs`.

**Tech Stack:** Next.js App Router (Server Actions, Route Handler), Prisma/PostgreSQL, `ical-generator` 7.2, vitest (`npm test` / `npm run test:db`), Tailwind.

## Global Constraints

Aus der Spec `docs/superpowers/specs/2026-12-08-persoenliche-ical-links-design.md` und den Projektregeln:

- UI-Texte, Fehlermeldungen und Kommentare auf **Deutsch**; Code-Bezeichner wie in der jeweiligen Datei.
- **Niemals committen oder pushen**, außer der Nutzer fordert es ausdrücklich an. Es gibt deshalb in diesem Plan **keine Commit-Schritte**; Dateien nur in der Arbeitskopie ändern. Nie `git add -A`; nie `android/`, `AGENTS.md`, `docs/agents/`, `.superpowers/` committen.
- Token: **256 Bit** (`crypto.randomBytes(32)` → base64url, 43 Zeichen), im Klartext in `User.icalToken` (String?, `@unique`) + `icalTokenCreatedAt` (DateTime?). Nie ins Log schreiben.
- URL: `${AUTH_URL ohne abschließenden Slash}/kalender/ics/u/${token}`; zusätzlich `webcal://`-Variante. Route ist über das bestehende Präfix `/kalender/ics` in `PUBLIC_PATH_PREFIXES` (`src/middleware.ts`) bereits öffentlich – **keine Middleware-Änderung**.
- Unbekanntes Token → HTTP **404** mit `{ error: 'Ungültiger Kalender-Link.' }`. Inaktiver Benutzer (`isActive === false`: deaktiviert oder selbst gelöscht; Token bleibt gespeichert) → HTTP **200**, gültiger **leerer** Kalender „APP-17 – Zugang beendet". Aktiv → Kalender „APP-17 – Meine Termine".
- Antwort: `Content-Type: text/calendar; charset=utf-8`, `Cache-Control: no-store`, Kalender-TTL 1 Stunde (`buildIcsCalendar(name, events, { ttlSeconds: 3600 })`).
- Terminumfang = **identisch zur Kalenderseite** (`src/app/(app)/kalender/page.tsx`): eigene Heimat-Organisation; abschnittsweite im eigenen Abschnitt (`organization` id/parentId = `homeAbschnittOrganizationId`); `{ category: 'ALLGEMEIN', isDistrictWide: true }`; **nur wenn `canViewDroneModule`**: `category DROHNENGRUPPE` mit eigener `droneGroupId` oder `null` (bezirksweit). Nachfilter wie in der Seite (Drohnengruppen-Termine nur bei `canViewDroneModule` UND `droneGroupId === null || === user.droneGroupId`). Ebenen-Schalter sind rein clientseitig → **alle** Ebenen im Feed.
- Sondergruppen-Filter wie im Client (`kalender-with-layers.tsx`): `User.ausgeblendeteSondergruppenIds` **leer** ⇒ alle *aktiven* Sondergruppen ausgeblendet (Opt-in); **nicht leer** ⇒ genau diese ausgeblendet (neue Gruppen sichtbar); Termine ohne `sondergruppeId` immer enthalten.
- Zeitfenster: `endsAt >= jetzt − 90 Tage`, sortiert nach `startsAt` aufsteigend.
- Berechtigung Admin-Funktionen: Token lesen/erneuern nur mit `canManageUserRecord(currentUser, target)`; Mitglied nur für sich selbst (`requireUser`, ID aus der Sitzung). Token wird nur für den einen geöffneten Benutzer geladen (nicht in Listenzeilen).
- Tests: Unit mit `npm test`; DB-Tests nur gegen die **lokale** DB (`npx vitest run --config vitest.db.config.ts <datei>`), Fixtures mit `RUN`-Präfix, Aufräumen in `afterAll`.
- Migration **von Hand schreiben** (nie `prisma migrate dev/reset`, nie `prisma format`); lokal mit `npm run db:deploy` anwenden.
- Nicht Teil dieses Plans: Ebenen-Schalter speichern, „zuletzt abgerufen", Token entfernen (ohne neu), Push-artige Aktualisierung, Umbau der alten Org-Feeds, Refactoring von `kalender/page.tsx`.

---

## Dateiübersicht

| Datei | Aktion | Verantwortung |
|---|---|---|
| `prisma/schema.prisma` | ändern | zwei neue `User`-Felder |
| `prisma/migrations/20261208110000_user_ical_token/migration.sql` | neu | Spalten + Unique-Index |
| `src/lib/calendar/ical-token.ts` | neu | Token erzeugen, URL bauen, Plausibilitätsprüfung (rein, ohne DB) |
| `src/lib/calendar/ical-token-store.ts` | neu | DB: Token anlegen (falls fehlt) / erneuern |
| `src/lib/calendar/ics.ts` | ändern | optionaler 3. Parameter `{ ttlSeconds }` |
| `src/lib/calendar/user-feed.ts` | neu | Filterlogik + Query + Laden der Feed-Termine |
| `src/app/(app)/kalender/ics/u/[token]/route.ts` | neu | öffentliche Feed-Route |
| `src/app/(app)/profile/ical/{page.tsx,actions.ts,ical-panel.tsx}` | neu | Mitglieder-Seite |
| `src/components/layout/profile-menu.tsx` | ändern | Menüeintrag „Persönliche iCAL URL" |
| `src/lib/calendar/ical-token-access.ts` | neu | Admin-Zugriff `…As(currentUser, targetId)` |
| `src/app/(app)/admin/benutzer/ical-actions.ts` | neu | Server Actions (dünne Wrapper) |
| `src/components/admin/user-form-sheet.tsx` | ändern | Abschnitt „iCAL-Link" |
| `src/components/calendar/CLAUDE.md`, `src/app/datenschutz/page.tsx`, `CLAUDE.md` | ändern | Doku/Datenschutz |
| Tests: `*.test.ts` neben den jeweiligen Dateien | neu | siehe Tasks |

---

### Task 1: Schema + Migration

**Files:**
- Modify: `prisma/schema.prisma` (nach dem Feld `mcpAccess McpAccess @default(NONE)`, ca. Zeile 328)
- Create: `prisma/migrations/20261208110000_user_ical_token/migration.sql`

**Interfaces:**
- Produces: Prisma-Felder `User.icalToken: string | null`, `User.icalTokenCreatedAt: Date | null`; Index `User_icalToken_key`.

- [ ] **Step 1: Felder im Schema ergänzen**

Per Edit direkt nach der Zeile `  mcpAccess McpAccess @default(NONE)` einfügen (nur diese Stelle ändern, **kein** `prisma format`):

```prisma

  // Persönlicher, widerrufbarer iCAL-Abo-Link (Route /kalender/ics/u/[token], siehe
  // docs/superpowers/specs/2026-12-08-persoenliche-ical-links-design.md). Klartext, weil der Link in der App
  // wieder angezeigt werden muss; 256 Bit Zufall. null = noch nie angefordert. Bleibt bei Deaktivierung und
  // Konto-Anonymisierung erhalten, damit der Feed dann einen leeren Kalender liefert (statt 404).
  icalToken          String?   @unique
  icalTokenCreatedAt DateTime?
```

- [ ] **Step 2: Migration von Hand schreiben**

`prisma/migrations/20261208110000_user_ical_token/migration.sql`:

```sql
-- AlterTable
ALTER TABLE "User" ADD COLUMN "icalToken" TEXT,
ADD COLUMN "icalTokenCreatedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "User_icalToken_key" ON "User"("icalToken");
```

- [ ] **Step 3: Lokal anwenden, Client erzeugen, Schema prüfen**

Run (lokale Dev-DB muss laufen: `docker compose -f docker-compose.dev.yml up -d`):

```bash
npm run db:deploy
npx prisma generate
npx prisma validate
export DATABASE_URL="$(grep '^DATABASE_URL=' .env | cut -d= -f2- | tr -d '"')"
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
```

Expected: `db:deploy` meldet `20261208110000_user_ical_token` als angewendet; `validate` „is valid"; `migrate diff` meldet „No difference detected" (Exit 0). Die URL nicht ausgeben/loggen.

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: keine Fehler.

---

### Task 2: Token-Helfer + Speicherfunktionen

**Files:**
- Create: `src/lib/calendar/ical-token.ts`
- Create: `src/lib/calendar/ical-token.test.ts`
- Create: `src/lib/calendar/ical-token-store.ts`
- Create: `src/lib/calendar/ical-token-store.db.test.ts`

**Interfaces:**
- Produces (`ical-token.ts`):
  - `generateIcalToken(): string` – 43 Zeichen base64url
  - `isPlausibleIcalToken(token: string): boolean` – `/^[A-Za-z0-9_-]{43}$/`
  - `buildIcalUrls(token: string, baseUrl?: string): { https: string; webcal: string }` – `baseUrl` Standard `process.env.AUTH_URL ?? ''`
- Produces (`ical-token-store.ts`):
  - `type IcalTokenInfo = { token: string; createdAt: Date }`
  - `createIcalTokenIfMissing(userId: string): Promise<IcalTokenInfo>` – atomar, erzeugt nur wenn keiner existiert
  - `regenerateIcalToken(userId: string): Promise<IcalTokenInfo>` – überschreibt immer
  - `getIcalToken(userId: string): Promise<IcalTokenInfo | null>`

- [ ] **Step 1: Failing Unit-Test**

`src/lib/calendar/ical-token.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildIcalUrls, generateIcalToken, isPlausibleIcalToken } from './ical-token';

describe('generateIcalToken', () => {
  it('liefert 43 URL-sichere Zeichen (256 Bit base64url) und jedes Mal einen anderen Wert', () => {
    const a = generateIcalToken();
    const b = generateIcalToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });
});

describe('isPlausibleIcalToken', () => {
  it('akzeptiert erzeugte Token und verwirft alles andere', () => {
    expect(isPlausibleIcalToken(generateIcalToken())).toBe(true);
    expect(isPlausibleIcalToken('kurz')).toBe(false);
    expect(isPlausibleIcalToken('a'.repeat(44))).toBe(false);
    expect(isPlausibleIcalToken(`${'a'.repeat(42)}!`)).toBe(false);
    expect(isPlausibleIcalToken('')).toBe(false);
  });
});

describe('buildIcalUrls', () => {
  it('baut https- und webcal-URL und entfernt einen abschließenden Slash der Basis', () => {
    const urls = buildIcalUrls('TOKEN', 'https://app.example.at/');
    expect(urls.https).toBe('https://app.example.at/kalender/ics/u/TOKEN');
    expect(urls.webcal).toBe('webcal://app.example.at/kalender/ics/u/TOKEN');
  });

  it('versteht auch eine http-Basis (lokale Entwicklung)', () => {
    expect(buildIcalUrls('T', 'http://localhost:3000').webcal).toBe('webcal://localhost:3000/kalender/ics/u/T');
  });
});
```

- [ ] **Step 2: Test laufen lassen – muss fehlschlagen**

Run: `npx vitest run src/lib/calendar/ical-token.test.ts`
Expected: FAIL (Modul `./ical-token` nicht gefunden).

- [ ] **Step 3: Implementierung**

`src/lib/calendar/ical-token.ts`:

```ts
import crypto from 'crypto';

/** 256 Bit Zufall, base64url (43 Zeichen) - als Teil einer URL und als einziges Geheimnis des iCAL-Feeds. */
export function generateIcalToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Billige Formprüfung vor dem DB-Zugriff: Müll-Token gar nicht erst nachschlagen. */
export function isPlausibleIcalToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** https-Link (zum Kopieren) und webcal-Link (öffnet direkt die Kalender-App). */
export function buildIcalUrls(
  token: string,
  baseUrl: string = process.env.AUTH_URL ?? '',
): { https: string; webcal: string } {
  const base = baseUrl.replace(/\/$/, '');
  const https = `${base}/kalender/ics/u/${token}`;
  return { https, webcal: https.replace(/^https?:\/\//, 'webcal://') };
}
```

- [ ] **Step 4: Unit-Test grün**

Run: `npx vitest run src/lib/calendar/ical-token.test.ts`
Expected: PASS (4 Tests).

- [ ] **Step 5: Failing DB-Test für die Speicherfunktionen**

`src/lib/calendar/ical-token-store.db.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { createIcalTokenIfMissing, getIcalToken, regenerateIcalToken } from './ical-token-store';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `ical-store-${Date.now()}`;
let orgId = '';
let userId = '';

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { name: `${RUN}-org`, nummer: `${RUN}-org`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  userId = (
    await prisma.user.create({
      data: { email: `${RUN}@example.local`, passwordHash: 'x', firstName: 'A', lastName: 'B', homeOrganizationId: orgId },
    })
  ).id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('ical-token-store', () => {
  it('hat zunächst keinen Token', async () => {
    expect(await getIcalToken(userId)).toBeNull();
  });

  it('createIcalTokenIfMissing legt einen Token an und liefert beim zweiten Aufruf denselben', async () => {
    const first = await createIcalTokenIfMissing(userId);
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const second = await createIcalTokenIfMissing(userId);
    expect(second.token).toBe(first.token);
    expect(second.createdAt.getTime()).toBe(first.createdAt.getTime());
    expect((await getIcalToken(userId))?.token).toBe(first.token);
  });

  it('regenerateIcalToken ersetzt den Token; der alte ist danach nirgends mehr gespeichert', async () => {
    const before = await createIcalTokenIfMissing(userId);
    const after = await regenerateIcalToken(userId);
    expect(after.token).not.toBe(before.token);
    expect(await prisma.user.count({ where: { icalToken: before.token } })).toBe(0);
    expect((await getIcalToken(userId))?.token).toBe(after.token);
  });
});
```

Run: `npx vitest run --config vitest.db.config.ts src/lib/calendar/ical-token-store.db.test.ts`
Expected: FAIL (Modul `./ical-token-store` fehlt).

- [ ] **Step 6: Implementierung**

`src/lib/calendar/ical-token-store.ts`:

```ts
import { prisma } from '@/lib/db/prisma';
import { generateIcalToken } from './ical-token';

export interface IcalTokenInfo {
  token: string;
  createdAt: Date;
}

export async function getIcalToken(userId: string): Promise<IcalTokenInfo | null> {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { icalToken: true, icalTokenCreatedAt: true } });
  if (!row?.icalToken || !row.icalTokenCreatedAt) return null;
  return { token: row.icalToken, createdAt: row.icalTokenCreatedAt };
}

/** Erzeugt den Token nur, wenn noch keiner existiert (atomar über das `icalToken: null`-Kriterium, damit zwei
 * gleichzeitige Klicks nicht zwei verschiedene Links erzeugen). */
export async function createIcalTokenIfMissing(userId: string): Promise<IcalTokenInfo> {
  await prisma.user.updateMany({
    where: { id: userId, icalToken: null },
    data: { icalToken: generateIcalToken(), icalTokenCreatedAt: new Date() },
  });
  const info = await getIcalToken(userId);
  if (!info) throw new Error('iCAL-Token konnte nicht angelegt werden (Benutzer nicht gefunden?).');
  return info;
}

/** Ersetzt den Token immer; der alte Link liefert danach 404. */
export async function regenerateIcalToken(userId: string): Promise<IcalTokenInfo> {
  const token = generateIcalToken();
  const createdAt = new Date();
  await prisma.user.update({ where: { id: userId }, data: { icalToken: token, icalTokenCreatedAt: createdAt } });
  return { token, createdAt };
}
```

- [ ] **Step 7: DB-Test grün**

Run: `npx vitest run --config vitest.db.config.ts src/lib/calendar/ical-token-store.db.test.ts`
Expected: PASS (3 Tests).

---

### Task 3: `buildIcsCalendar` mit optionaler TTL

**Files:**
- Modify: `src/lib/calendar/ics.ts`
- Create: `src/lib/calendar/ics.test.ts`

**Interfaces:**
- Produces: `buildIcsCalendar(name: string, events: PrismaEvent[], options?: { ttlSeconds?: number }): string` – ohne `options` unverändertes Verhalten (die alten Feeds und der Einzel-Termin-Download bleiben gleich).

- [ ] **Step 1: Failing Test**

`src/lib/calendar/ics.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { buildIcsCalendar } from './ics';

describe('buildIcsCalendar', () => {
  it('liefert ohne Optionen weiterhin einen gültigen Kalender ohne Refresh-Hinweis', () => {
    const ics = buildIcsCalendar('Test', []);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).not.toMatch(/REFRESH-INTERVAL|X-PUBLISHED-TTL/);
  });

  it('setzt mit ttlSeconds einen Refresh-Hinweis von einer Stunde', () => {
    const ics = buildIcsCalendar('Test', [], { ttlSeconds: 3600 });
    expect(ics).toMatch(/PT1H/);
  });
});
```

Run: `npx vitest run src/lib/calendar/ics.test.ts`
Expected: zweiter Test FAIL (kein `PT1H`).

- [ ] **Step 2: Implementierung**

`src/lib/calendar/ics.ts` ersetzen durch:

```ts
import ical from 'ical-generator';
import type { Event as PrismaEvent } from '@prisma/client';

export interface BuildIcsOptions {
  /** Empfohlenes Abruf-Intervall für Kalender-Apps (Sekunden); ohne Angabe wird kein Hinweis geschrieben. */
  ttlSeconds?: number;
}

export function buildIcsCalendar(name: string, events: PrismaEvent[], options: BuildIcsOptions = {}): string {
  const calendar = ical({ name, timezone: 'Europe/Vienna' });
  if (options.ttlSeconds !== undefined) {
    calendar.ttl(options.ttlSeconds);
  }

  for (const event of events) {
    calendar.createEvent({
      id: event.id,
      start: event.startsAt,
      end: event.endsAt,
      allDay: event.allDay,
      summary: event.title,
      description: event.description ?? undefined,
      location: event.location ?? undefined,
      timezone: 'Europe/Vienna',
    });
  }

  return calendar.toString();
}
```

- [ ] **Step 3: Test grün + Typecheck**

Run: `npx vitest run src/lib/calendar/ics.test.ts && npx tsc --noEmit`
Expected: PASS, keine Typfehler. (Falls `PT1H` im Ausgabeformat anders erscheint, den regulären Ausdruck an die tatsächliche Ausgabe anpassen – nicht die Implementierung.)

---

### Task 4: Feed-Logik `user-feed.ts` (Filter, Query, Laden)

**Files:**
- Create: `src/lib/calendar/user-feed.ts`
- Create: `src/lib/calendar/user-feed.test.ts` (Unit)
- Create: `src/lib/calendar/user-feed.db.test.ts` (DB)

**Interfaces:**
- Consumes: `canViewDroneModule(user: SessionUser)` aus `@/lib/auth/permissions`; `findUserWithRelationsById(id)` und `buildSessionUser(user)` aus `@/lib/auth/build-session-user`; Typ `SessionUser` aus `@/types/next-auth`.
- Produces:
  - `FEED_WINDOW_DAYS = 90`
  - `isHiddenBySondergruppeFilter(sondergruppeId: string | null, hiddenIds: string[], activeSondergruppenIds: string[]): boolean`
  - `isVisibleInUserFeed(event: { category: 'ALLGEMEIN' | 'DROHNENGRUPPE'; droneGroupId: string | null }, viewer: UserFeedViewer): boolean` (Nachfilter wie `kalender/page.tsx`)
  - `buildUserEventsWhere(viewer: UserFeedViewer, now: Date): Prisma.EventWhereInput`
  - `loadUserFeedEvents(userId: string, now?: Date): Promise<Event[]>` – lädt Benutzer + Sitzungsdaten live, wendet Query, Nachfilter und Sondergruppen-Filter an
  - `type UserFeedViewer = SessionUser` (alias, damit Tests ein Objekt bauen können)

- [ ] **Step 1: Failing Unit-Test (reine Filterlogik + Where)**

`src/lib/calendar/user-feed.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { SessionUser } from '@/types/next-auth';
import { buildUserEventsWhere, isHiddenBySondergruppeFilter, isVisibleInUserFeed } from './user-feed';

const NOW = new Date('2026-12-08T10:00:00Z');

function viewer(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'u1',
    email: 'u@example.local',
    name: 'U',
    homeOrganizationId: 'ff-1',
    homeOrganizationType: 'FEUERWEHR',
    secondaryOrganizationId: null,
    homeAbschnittOrganizationId: 'abs-1',
    feuerwehrAdminOrgIds: [],
    abschnittAdminOrgIds: [],
    isBezirksAdmin: false,
    isBezirksDrohnenAdmin: false,
    isAbschnittskommandoMitglied: false,
    isDrohnengruppeMember: false,
    droneGroupId: null,
    droneGroupRole: null,
    ...overrides,
  };
}

describe('isHiddenBySondergruppeFilter', () => {
  const active = ['jugend', 'schadstoff', 'afkdo'];

  it('Termine ohne Sondergruppe sind nie ausgeblendet', () => {
    expect(isHiddenBySondergruppeFilter(null, [], active)).toBe(false);
    expect(isHiddenBySondergruppeFilter(null, ['jugend'], active)).toBe(false);
  });

  it('leere Auswahl = Opt-in-Standard: alle aktiven Sondergruppen sind ausgeblendet', () => {
    expect(isHiddenBySondergruppeFilter('jugend', [], active)).toBe(true);
    expect(isHiddenBySondergruppeFilter('schadstoff', [], active)).toBe(true);
  });

  it('leere Auswahl + inaktive Sondergruppe: nicht ausgeblendet (wie im Client)', () => {
    expect(isHiddenBySondergruppeFilter('alt', [], active)).toBe(false);
  });

  it('gespeicherte Auswahl blendet genau diese aus, neue Gruppen sind sichtbar', () => {
    const hidden = ['jugend', 'afkdo'];
    expect(isHiddenBySondergruppeFilter('jugend', hidden, active)).toBe(true);
    expect(isHiddenBySondergruppeFilter('afkdo', hidden, active)).toBe(true);
    expect(isHiddenBySondergruppeFilter('schadstoff', hidden, active)).toBe(false);
    expect(isHiddenBySondergruppeFilter('neu', hidden, [...active, 'neu'])).toBe(false);
  });
});

describe('isVisibleInUserFeed', () => {
  it('ALLGEMEIN ist immer sichtbar', () => {
    expect(isVisibleInUserFeed({ category: 'ALLGEMEIN', droneGroupId: null }, viewer())).toBe(true);
  });

  it('DROHNENGRUPPE nur für Modul-Mitglieder und nur eigene Gruppe oder bezirksweit', () => {
    const nonMember = viewer();
    const member = viewer({ isDrohnengruppeMember: true, droneGroupId: 'g1' });
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: null }, nonMember)).toBe(false);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: 'g1' }, nonMember)).toBe(false);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: 'g1' }, member)).toBe(true);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: null }, member)).toBe(true);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: 'g2' }, member)).toBe(false);
  });
});

describe('buildUserEventsWhere', () => {
  it('enthält ohne Drohnenmodul genau die drei ALLGEMEIN-Zweige und das 90-Tage-Fenster', () => {
    const where = buildUserEventsWhere(viewer(), NOW);
    expect(where.endsAt).toEqual({ gte: new Date('2026-09-09T10:00:00Z') });
    const or = where.OR as unknown[];
    expect(or).toHaveLength(3);
    expect(or[0]).toEqual({ organizationId: 'ff-1' });
    expect(or[1]).toEqual({
      isSectionWide: true,
      organization: { OR: [{ id: 'abs-1' }, { parentId: 'abs-1' }] },
    });
    expect(or[2]).toEqual({ category: 'ALLGEMEIN', isDistrictWide: true });
  });

  it('fügt für Drohnenmodul-Mitglieder den Drohnengruppen-Zweig hinzu', () => {
    const where = buildUserEventsWhere(viewer({ isDrohnengruppeMember: true, droneGroupId: 'g1' }), NOW);
    const or = where.OR as unknown[];
    expect(or).toHaveLength(4);
    expect(or[3]).toEqual({ category: 'DROHNENGRUPPE', OR: [{ droneGroupId: 'g1' }, { droneGroupId: null }] });
  });
});
```

Run: `npx vitest run src/lib/calendar/user-feed.test.ts`
Expected: FAIL (Modul fehlt).

- [ ] **Step 2: Implementierung**

`src/lib/calendar/user-feed.ts`:

```ts
import type { Event, Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { buildSessionUser, findUserWithRelationsById } from '@/lib/auth/build-session-user';
import { canViewDroneModule } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';

export type UserFeedViewer = SessionUser;

/** Ein Abo-Kalender enthält Termine, die höchstens so lange vorbei sind (Spec: 90 Tage Rückblick). */
export const FEED_WINDOW_DAYS = 90;

/**
 * Spiegel des clientseitigen Sondergruppen-Filters (components/calendar/kalender-with-layers.tsx):
 * - ohne Sondergruppe: nie ausgeblendet
 * - `hiddenIds` leer = "noch nie eine Auswahl getroffen" = Opt-in-Standard: alle AKTIVEN Sondergruppen ausgeblendet
 * - `hiddenIds` nicht leer = echte, gespeicherte Auswahl: genau diese ausgeblendet, neue Gruppen sichtbar
 */
export function isHiddenBySondergruppeFilter(
  sondergruppeId: string | null,
  hiddenIds: string[],
  activeSondergruppenIds: string[],
): boolean {
  if (!sondergruppeId) return false;
  if (hiddenIds.length === 0) return activeSondergruppenIds.includes(sondergruppeId);
  return hiddenIds.includes(sondergruppeId);
}

/** Nachfilter wie in kalender/page.tsx (der Own-Org-Zweig der Query kennt keine Kategorie). */
export function isVisibleInUserFeed(
  event: { category: 'ALLGEMEIN' | 'DROHNENGRUPPE'; droneGroupId: string | null },
  viewer: UserFeedViewer,
): boolean {
  if (event.category !== 'DROHNENGRUPPE') return true;
  return canViewDroneModule(viewer) && (event.droneGroupId === null || event.droneGroupId === viewer.droneGroupId);
}

/**
 * Query-Spiegel von kalender/page.tsx (BEIDE müssen synchron bleiben, siehe Liste der Sichtbarkeits-Stellen in
 * src/components/calendar/CLAUDE.md): eigene Heimat-Organisation, abschnittsweit im eigenen Abschnitt, bezirksweit
 * (ALLGEMEIN), und nur mit Drohnenmodul die eigene bzw. bezirksweite Drohnengruppe - plus Zeitfenster.
 */
export function buildUserEventsWhere(viewer: UserFeedViewer, now: Date): Prisma.EventWhereInput {
  const windowStart = new Date(now.getTime() - FEED_WINDOW_DAYS * 86_400_000);
  return {
    endsAt: { gte: windowStart },
    OR: [
      { organizationId: viewer.homeOrganizationId },
      {
        isSectionWide: true,
        organization: {
          OR: [{ id: viewer.homeAbschnittOrganizationId }, { parentId: viewer.homeAbschnittOrganizationId }],
        },
      },
      { category: 'ALLGEMEIN' as const, isDistrictWide: true },
      ...(canViewDroneModule(viewer)
        ? [{ category: 'DROHNENGRUPPE' as const, OR: [{ droneGroupId: viewer.droneGroupId }, { droneGroupId: null }] }]
        : []),
    ],
  };
}

/** Lädt die Feed-Termine eines AKTIVEN Benutzers live aus dem aktuellen Datenbankzustand. */
export async function loadUserFeedEvents(userId: string, now: Date = new Date()): Promise<Event[]> {
  const dbUser = await findUserWithRelationsById(userId);
  if (!dbUser) return [];
  const viewer = await buildSessionUser(dbUser);

  const [events, activeSondergruppen] = await Promise.all([
    prisma.event.findMany({ where: buildUserEventsWhere(viewer, now), orderBy: { startsAt: 'asc' } }),
    prisma.sondergruppe.findMany({ where: { isActive: true }, select: { id: true } }),
  ]);
  const activeIds = activeSondergruppen.map((g) => g.id);
  const hiddenIds = dbUser.ausgeblendeteSondergruppenIds;

  return events.filter(
    (event) =>
      isVisibleInUserFeed(event, viewer) && !isHiddenBySondergruppeFilter(event.sondergruppeId, hiddenIds, activeIds),
  );
}
```

- [ ] **Step 3: Unit-Test grün + Typecheck**

Run: `npx vitest run src/lib/calendar/user-feed.test.ts && npx tsc --noEmit`
Expected: PASS (alle Tests), keine Typfehler. (Falls `SessionUser` weitere Pflichtfelder hat, die `viewer()` im Test ergänzen – die Typprüfung nennt sie.)

- [ ] **Step 4: DB-Test schreiben (Sichtbarkeit End-to-End inkl. Parität)**

`src/lib/calendar/user-feed.db.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { loadUserFeedEvents } from './user-feed';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `feed-${Date.now()}`;
const NOW = new Date();
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000);

let abschnittId = '';
let otherAbschnittId = '';
let ownOrgId = '';
let siblingOrgId = '';
let foreignOrgId = '';
let group1Id = '';
let group2Id = '';
let jugendId = '';
let schadstoffId = '';
let creatorId = '';
const userIds: string[] = [];
const eventIds: string[] = [];

async function mkUser(suffix: string, data: Record<string, unknown> = {}) {
  const user = await prisma.user.create({
    data: {
      email: `${RUN}-${suffix}@example.local`,
      passwordHash: 'x',
      firstName: 'Vor',
      lastName: suffix,
      homeOrganizationId: ownOrgId,
      ...data,
    },
  });
  userIds.push(user.id);
  return user;
}

async function mkEvent(title: string, data: Record<string, unknown>) {
  const event = await prisma.event.create({
    data: {
      title: `${RUN} ${title}`,
      startsAt: day(5),
      endsAt: day(5.1),
      organizationId: ownOrgId,
      createdById: creatorId,
      ...data,
    },
  });
  eventIds.push(event.id);
  return event;
}

const titles = (events: { title: string }[]) => events.map((e) => e.title.replace(`${RUN} `, '')).sort();

beforeAll(async () => {
  abschnittId = (await prisma.organization.create({ data: { name: `${RUN}-abs`, nummer: `${RUN}-abs`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  otherAbschnittId = (await prisma.organization.create({ data: { name: `${RUN}-abs2`, nummer: `${RUN}-abs2`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  ownOrgId = (await prisma.organization.create({ data: { name: `${RUN}-own`, nummer: `${RUN}-own`, type: 'FEUERWEHR', parentId: abschnittId } })).id;
  siblingOrgId = (await prisma.organization.create({ data: { name: `${RUN}-sib`, nummer: `${RUN}-sib`, type: 'FEUERWEHR', parentId: abschnittId } })).id;
  foreignOrgId = (await prisma.organization.create({ data: { name: `${RUN}-foreign`, nummer: `${RUN}-foreign`, type: 'FEUERWEHR', parentId: otherAbschnittId } })).id;
  group1Id = (await prisma.droneGroup.create({ data: { name: `${RUN}-g1`, organizationId: abschnittId } })).id;
  group2Id = (await prisma.droneGroup.create({ data: { name: `${RUN}-g2`, organizationId: otherAbschnittId } })).id;
  jugendId = (await prisma.sondergruppe.create({ data: { name: `${RUN}-Jugend`, sortOrder: 900_000 + (Date.now() % 90_000) } })).id;
  schadstoffId = (await prisma.sondergruppe.create({ data: { name: `${RUN}-Schadstoff`, sortOrder: 990_000 + (Date.now() % 9_000) } })).id;
  creatorId = (await mkUser('creator')).id;

  await mkEvent('eigene-ff', {});
  await mkEvent('abschnitt-sibling', { organizationId: siblingOrgId, isSectionWide: true });
  await mkEvent('nur-sibling', { organizationId: siblingOrgId });
  await mkEvent('fremder-abschnitt-sectionwide', { organizationId: foreignOrgId, isSectionWide: true });
  await mkEvent('bezirksweit', { organizationId: foreignOrgId, isDistrictWide: true });
  await mkEvent('drohne-g1', { category: 'DROHNENGRUPPE', droneGroupId: group1Id, organizationId: abschnittId });
  await mkEvent('drohne-g2', { category: 'DROHNENGRUPPE', droneGroupId: group2Id, organizationId: otherAbschnittId });
  await mkEvent('drohne-bezirk', { category: 'DROHNENGRUPPE', droneGroupId: null, organizationId: abschnittId });
  // Drohnen-Termin der EIGENEN Organisation: der Own-Org-Zweig der Query kennt keine Kategorie -> Nachfilter muss greifen.
  await mkEvent('drohne-eigene-org-g2', { category: 'DROHNENGRUPPE', droneGroupId: group2Id, organizationId: ownOrgId });
  await mkEvent('jugend', { sondergruppeId: jugendId });
  await mkEvent('schadstoff', { sondergruppeId: schadstoffId });
  await mkEvent('vor-60-tagen', { startsAt: day(-60), endsAt: day(-59.9) });
  await mkEvent('vor-120-tagen', { startsAt: day(-120), endsAt: day(-119.9) });
});

afterAll(async () => {
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.drohnengruppeMembership.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.sondergruppe.deleteMany({ where: { id: { in: [jugendId, schadstoffId] } } });
  await prisma.droneGroup.deleteMany({ where: { id: { in: [group1Id, group2Id] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ownOrgId, siblingOrgId, foreignOrgId] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [abschnittId, otherAbschnittId] } } });
});

describe('loadUserFeedEvents', () => {
  it('Mitglied ohne Drohnengruppe und ohne Auswahl: eigene FF, Abschnitt, Bezirk, Zeitfenster; keine Sondergruppen, keine Drohnen', async () => {
    const user = await mkUser('plain');
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result).toEqual(['abschnitt-sibling', 'bezirksweit', 'eigene-ff', 'vor-60-tagen']);
  });

  it('Sondergruppen: gespeicherte Auswahl blendet nur die genannten aus (Schadstoffgruppe abonniert = nicht ausgeblendet)', async () => {
    const user = await mkUser('auswahl', { ausgeblendeteSondergruppenIds: [jugendId] });
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result).toContain('schadstoff');
    expect(result).not.toContain('jugend');
  });

  it('Filteränderung wirkt beim nächsten Abruf', async () => {
    const user = await mkUser('wechsel', { ausgeblendeteSondergruppenIds: [jugendId, schadstoffId] });
    const before = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(before).not.toContain('schadstoff');
    await prisma.user.update({ where: { id: user.id }, data: { ausgeblendeteSondergruppenIds: [jugendId] } });
    const after = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(after).toContain('schadstoff');
  });

  it('Drohnengruppen-Mitglied sieht eigene Gruppe und bezirksweite Drohnen-Termine, nie die einer fremden Gruppe', async () => {
    const user = await mkUser('pilot');
    await prisma.drohnengruppeMembership.create({ data: { userId: user.id, droneGroupId: group1Id, role: 'PILOT' } });
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result).toContain('drohne-g1');
    expect(result).toContain('drohne-bezirk');
    expect(result).not.toContain('drohne-g2');
    expect(result).not.toContain('drohne-eigene-org-g2');
  });

  it('Nicht-Mitglied der Drohnengruppe sieht keinen Drohnen-Termin, auch nicht den der eigenen Organisation', async () => {
    const user = await mkUser('nichtpilot');
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result.filter((t) => t.startsWith('drohne'))).toEqual([]);
  });

  it('unbekannte Benutzer-ID liefert eine leere Liste', async () => {
    expect(await loadUserFeedEvents('gibt-es-nicht', NOW)).toEqual([]);
  });
});
```

- [ ] **Step 5: DB-Test laufen lassen**

Run: `npx vitest run --config vitest.db.config.ts src/lib/calendar/user-feed.db.test.ts`
Expected: PASS (6 Tests). Fehlschläge zuerst als Fixture-Fehler prüfen (z. B. ein weiteres Pflichtfeld an `droneGroup`/`sondergruppe` – Meldung nennt es), nicht die Filterlogik ändern.

---

### Task 5: Feed-Route `/kalender/ics/u/[token]`

**Files:**
- Create: `src/app/(app)/kalender/ics/u/[token]/route.ts`
- Create: `src/app/(app)/kalender/ics/u/[token]/route.db.test.ts`

**Interfaces:**
- Consumes: `isPlausibleIcalToken`, `buildIcsCalendar(name, events, { ttlSeconds })`, `loadUserFeedEvents(userId)`.
- Produces: `GET(request: Request, ctx: { params: Promise<{ token: string }> }): Promise<NextResponse>`.

- [ ] **Step 1: Failing DB-Test**

`src/app/(app)/kalender/ics/u/[token]/route.db.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { regenerateIcalToken } from '@/lib/calendar/ical-token-store';
import { generateIcalToken } from '@/lib/calendar/ical-token';
import { GET } from './route';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `feedroute-${Date.now()}`;
let orgId = '';
let userId = '';
let eventId = '';

const call = (token: string) =>
  GET(new Request(`http://localhost/kalender/ics/u/${token}`), { params: Promise.resolve({ token }) });

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { name: `${RUN}-org`, nummer: `${RUN}-org`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  userId = (
    await prisma.user.create({
      data: { email: `${RUN}@example.local`, passwordHash: 'x', firstName: 'A', lastName: 'B', homeOrganizationId: orgId },
    })
  ).id;
  eventId = (
    await prisma.event.create({
      data: {
        title: `${RUN} Übung`,
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 90_000_000),
        organizationId: orgId,
        createdById: userId,
      },
    })
  ).id;
});

afterAll(async () => {
  await prisma.event.deleteMany({ where: { id: eventId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('GET /kalender/ics/u/[token]', () => {
  it('unbekanntes, aber wohlgeformtes Token -> 404', async () => {
    const response = await call(generateIcalToken());
    expect(response.status).toBe(404);
  });

  it('unplausibles Token -> 404 (ohne DB-Zugriff)', async () => {
    expect((await call('kurz')).status).toBe(404);
  });

  it('aktiver Benutzer -> 200, text/calendar, no-store, mit seinen Terminen', async () => {
    const { token } = await regenerateIcalToken(userId);
    const response = await call(token);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.text();
    expect(body).toContain('APP-17 – Meine Termine');
    expect(body).toContain(`${RUN} Übung`);
  });

  it('deaktivierter Benutzer -> 200 mit leerem Kalender "Zugang beendet"; Reaktivierung stellt die Termine wieder her', async () => {
    const { token } = await regenerateIcalToken(userId);
    await prisma.user.update({ where: { id: userId }, data: { isActive: false } });
    const off = await call(token);
    expect(off.status).toBe(200);
    const offBody = await off.text();
    expect(offBody).toContain('APP-17 – Zugang beendet');
    expect(offBody).not.toContain('BEGIN:VEVENT');

    await prisma.user.update({ where: { id: userId }, data: { isActive: true } });
    const on = await call(token);
    expect(await on.text()).toContain(`${RUN} Übung`);
  });

  it('neu generieren macht den alten Link ungültig (404) und der neue funktioniert', async () => {
    const old = await regenerateIcalToken(userId);
    const fresh = await regenerateIcalToken(userId);
    expect((await call(old.token)).status).toBe(404);
    expect((await call(fresh.token)).status).toBe(200);
  });

  it('hart gelöschter Benutzer -> 404', async () => {
    const temp = await prisma.user.create({
      data: { email: `${RUN}-temp@example.local`, passwordHash: 'x', firstName: 'T', lastName: 'T', homeOrganizationId: orgId },
    });
    const { token } = await regenerateIcalToken(temp.id);
    await prisma.user.delete({ where: { id: temp.id } });
    expect((await call(token)).status).toBe(404);
  });
});
```

Run: `npx vitest run --config vitest.db.config.ts "src/app/(app)/kalender/ics/u/[token]/route.db.test.ts"`
Expected: FAIL (`./route` fehlt).

- [ ] **Step 2: Route implementieren**

`src/app/(app)/kalender/ics/u/[token]/route.ts`:

```ts
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { buildIcsCalendar } from '@/lib/calendar/ics';
import { isPlausibleIcalToken } from '@/lib/calendar/ical-token';
import { loadUserFeedEvents } from '@/lib/calendar/user-feed';

// Persönlicher Abo-Link eines Mitglieds (siehe docs/superpowers/specs/2026-12-08-persoenliche-ical-links-design.md).
// Token-authentifiziert wie die anderen .ics-Feeds: /kalender/ics ist in middleware.ts bereits öffentlich.
//  - unbekanntes Token                     -> 404 (Kalender-Apps zeigen "Fehler", behalten aber alte Einträge)
//  - Benutzer inaktiv (deaktiviert/selbst gelöscht) -> 200 mit gültigem, LEEREM Kalender: so räumt die Kalender-App
//    ihre Einträge beim nächsten Abruf selbst weg (genau der Zweck: ausgetretene Mitglieder).
//  - sonst: Termine laut Kalenderseite + persönlichem Sondergruppen-Filter (lib/calendar/user-feed.ts)
const TTL_SECONDS = 3600;
const HEADERS = { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' };

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isPlausibleIcalToken(token)) {
    return NextResponse.json({ error: 'Ungültiger Kalender-Link.' }, { status: 404 });
  }

  const user = await prisma.user.findUnique({ where: { icalToken: token }, select: { id: true, isActive: true } });
  if (!user) {
    return NextResponse.json({ error: 'Ungültiger Kalender-Link.' }, { status: 404 });
  }

  if (!user.isActive) {
    return new NextResponse(buildIcsCalendar('APP-17 – Zugang beendet', [], { ttlSeconds: TTL_SECONDS }), {
      headers: HEADERS,
    });
  }

  const events = await loadUserFeedEvents(user.id);
  return new NextResponse(buildIcsCalendar('APP-17 – Meine Termine', events, { ttlSeconds: TTL_SECONDS }), {
    headers: HEADERS,
  });
}
```

- [ ] **Step 3: DB-Test grün**

Run: `npx vitest run --config vitest.db.config.ts "src/app/(app)/kalender/ics/u/[token]/route.db.test.ts"`
Expected: PASS (6 Tests). (Der Gedankenstrich „–" im Kalendernamen kann von ical-generator in der Ausgabe umgebrochen/escaped werden; falls `toContain` an einem Zeilenumbruch scheitert, im Test nur auf `Zugang beendet` bzw. `Meine Termine` prüfen.)

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: keine Fehler.

---

### Task 6: Mitglieder-Seite `/profile/ical` + Profilmenü

**Files:**
- Create: `src/app/(app)/profile/ical/actions.ts`
- Create: `src/app/(app)/profile/ical/ical-panel.tsx`
- Create: `src/app/(app)/profile/ical/page.tsx`
- Modify: `src/components/layout/profile-menu.tsx` (Block vor dem Kommentar `{/* Konto-Löschung direkt in der App …`, ca. Zeile 306)

**Interfaces:**
- Consumes: `createIcalTokenIfMissing`, `regenerateIcalToken`, `getIcalToken` (`ical-token-store`), `buildIcalUrls`, `CopyLinkButton` (`@/components/ui/copy-link-button`, Prop `text`), `requireUser` (`@/lib/auth/session`).
- Produces: Server Actions `createOwnIcalToken(): Promise<void>`, `regenerateOwnIcalToken(): Promise<void>` (nutzbar als `<form action>`), Seite `/profile/ical`.

- [ ] **Step 1: Server Actions**

`src/app/(app)/profile/ical/actions.ts`:

```ts
'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/session';
import { createIcalTokenIfMissing, regenerateIcalToken } from '@/lib/calendar/ical-token-store';

// Jedes Mitglied verwaltet ausschließlich den EIGENEN Link: die Benutzer-ID kommt aus der Sitzung, nie aus dem Formular.

export async function createOwnIcalToken(): Promise<void> {
  const user = await requireUser();
  await createIcalTokenIfMissing(user.id);
  revalidatePath('/profile/ical');
}

export async function regenerateOwnIcalToken(): Promise<void> {
  const user = await requireUser();
  await regenerateIcalToken(user.id);
  revalidatePath('/profile/ical');
}
```

- [ ] **Step 2: Client-Komponente (Neu-generieren mit Rückfrage)**

`src/app/(app)/profile/ical/ical-panel.tsx`:

```tsx
'use client';

import { CopyLinkButton } from '@/components/ui/copy-link-button';
import { createOwnIcalToken, regenerateOwnIcalToken } from './actions';

interface IcalPanelProps {
  /** null = noch nie angefordert. */
  urls: { https: string; webcal: string } | null;
  createdAtLabel: string | null;
}

export function IcalPanel({ urls, createdAtLabel }: IcalPanelProps) {
  if (!urls) {
    return (
      <form action={createOwnIcalToken}>
        <button
          type="submit"
          className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark"
        >
          Erstelle iCAL URL
        </button>
      </form>
    );
  }

  return (
    <div className="flex max-w-[640px] flex-col gap-4">
      <div>
        <div className="mb-1 text-sm font-semibold text-ink">Dein persönlicher Link</div>
        <div className="flex items-start gap-2">
          <p className="flex-1 break-all rounded-md border border-line bg-surface-sunken px-3 py-2 text-sm text-ink">
            {urls.https}
          </p>
          <CopyLinkButton text={urls.https} />
        </div>
        {createdAtLabel && <p className="mt-1 text-[13px] text-ink-muted">Erstellt am {createdAtLabel}</p>}
      </div>

      <a href={urls.webcal} className="text-sm font-medium text-brand hover:underline">
        In Kalender-App öffnen (webcal)
      </a>

      <form
        action={regenerateOwnIcalToken}
        onSubmit={(event) => {
          if (!window.confirm('Der bisherige Link funktioniert danach nicht mehr. Wirklich neu generieren?')) {
            event.preventDefault();
          }
        }}
      >
        <button type="submit" className="text-sm font-medium text-danger hover:underline">
          Neu generieren
        </button>
        <p className="mt-1 text-[13px] text-ink-muted">
          Nur nötig, wenn jemand Unbefugtes den Link bekommen hat. Danach musst du den neuen Link in deiner Kalender-App
          erneut eintragen.
        </p>
      </form>
    </div>
  );
}
```

- [ ] **Step 3: Seite**

`src/app/(app)/profile/ical/page.tsx`:

```tsx
import { requireUser } from '@/lib/auth/session';
import { getIcalToken } from '@/lib/calendar/ical-token-store';
import { buildIcalUrls } from '@/lib/calendar/ical-token';
import { IcalPanel } from './ical-panel';

export default async function PersoenlicheIcalUrlPage() {
  const user = await requireUser();
  const info = await getIcalToken(user.id);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] font-bold text-ink">Persönliche iCAL URL</h1>
      <div className="max-w-[640px] space-y-3 text-[15px] text-ink-muted">
        <p>
          Mit diesem Link kannst du deine Termine aus APP-17 in deiner Kalender-App (Google Kalender, Apple Kalender,
          Outlook, …) abonnieren. Er enthält die Termine, die du auch im Kalender der App siehst – inklusive deiner
          Drohnengruppe und der Sondergruppen, die du dort eingeblendet hast.
        </p>
        <p>
          Änderst du in der App den Filter, gilt das beim nächsten Aktualisieren deiner Kalender-App automatisch (je
          nach App dauert das einige Minuten bis Stunden).
        </p>
        <p className="font-semibold text-ink">
          Gib den Link nicht weiter: Wer ihn kennt, sieht deine Termine ohne Anmeldung.
        </p>
      </div>
      <IcalPanel
        urls={info ? buildIcalUrls(info.token) : null}
        createdAtLabel={info ? info.createdAt.toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' }) : null}
      />
    </div>
  );
}
```

- [ ] **Step 4: Profilmenü-Eintrag**

In `src/components/layout/profile-menu.tsx` direkt **vor** dem Kommentar `{/* Konto-Löschung direkt in der App (Apple App Store Richtlinie 5.1.1(v)) - auf Mobile UND Desktop. */}` einfügen:

```tsx
          <div className="mt-4 border-t border-neutral-200 pt-3">
            <Link
              href="/profile/ical"
              onClick={() => setOpen(false)}
              className="text-sm font-medium text-brand hover:underline"
            >
              Persönliche iCAL URL
            </Link>
          </div>

```

- [ ] **Step 5: Typecheck + Build**

Run: `npx tsc --noEmit && npm run build`
Expected: keine Fehler; Build listet `/profile/ical` und `/kalender/ics/u/[token]`.

- [ ] **Step 6: Sichtprüfung im Browser (lokal)**

`preview_start` mit dem Dev-Server, anmelden (lokaler Test-Admin aus dem Seed), im Profilmenü „Persönliche iCAL URL" öffnen: Button „Erstelle iCAL URL" → Link + Kopieren + webcal + „Neu generieren" erscheinen. Den angezeigten https-Link mit `curl -s -D - <link>` aufrufen: `200`, `text/calendar`, `Cache-Control: no-store`. Hinweis aus CLAUDE.md: Klick-Interaktionen im Browser-Tool hydratisieren evtl. nicht – dann Ergebnis über DB (`icalToken` gesetzt) und curl belegen und das offen sagen.

---

### Task 7: Admin – Abschnitt „iCAL-Link" in der Benutzerverwaltung

**Files:**
- Create: `src/lib/calendar/ical-token-access.ts`
- Create: `src/lib/calendar/ical-token-access.db.test.ts`
- Create: `src/app/(app)/admin/benutzer/ical-actions.ts`
- Modify: `src/components/admin/user-form-sheet.tsx` (Import-Zeile ca. 30, neuer Abschnitt nach dem `{canEditMcp && (…)}`-Block bzw. direkt vor `{serverError && …}` ca. Zeile 886)

**Interfaces:**
- Consumes: `assertPermission`, `canManageUserRecord` (`@/lib/auth/permissions`), `getIcalToken`/`createIcalTokenIfMissing`/`regenerateIcalToken`, `buildIcalUrls`, Typ `SessionUser`.
- Produces (`ical-token-access.ts`):
  - `type AdminIcalInfo = { https: string; webcal: string; createdAt: string | null } | null` (`null` = noch kein Token; `createdAt` ISO-String)
  - `readIcalTokenAs(currentUser: SessionUser, targetUserId: string): Promise<AdminIcalInfo>` – wirft `ForbiddenError`, wenn nicht erlaubt; wirft `Error('Benutzer nicht gefunden.')` bei unbekanntem Ziel
  - `regenerateIcalTokenAs(currentUser: SessionUser, targetUserId: string): Promise<NonNullable<AdminIcalInfo>>` – erzeugt auch, wenn noch keiner existiert
- Produces (`ical-actions.ts`, `'use server'`): `getIcalLinkForUser(userId: string): Promise<{ error?: string; info?: AdminIcalInfo }>`, `regenerateIcalLinkForUser(userId: string): Promise<{ error?: string; info?: NonNullable<AdminIcalInfo> }>`

- [ ] **Step 1: Failing DB-Test (Berechtigung)**

`src/lib/calendar/ical-token-access.db.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import type { SessionUser } from '@/types/next-auth';
import { readIcalTokenAs, regenerateIcalTokenAs } from './ical-token-access';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `ical-access-${Date.now()}`;
let orgId = '';
let otherOrgId = '';
let targetId = '';
let bezirksAdminTargetId = '';

function actor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'actor',
    email: 'a@example.local',
    name: 'A',
    homeOrganizationId: otherOrgId,
    homeOrganizationType: 'FEUERWEHR',
    secondaryOrganizationId: null,
    homeAbschnittOrganizationId: otherOrgId,
    feuerwehrAdminOrgIds: [],
    abschnittAdminOrgIds: [],
    isBezirksAdmin: false,
    isBezirksDrohnenAdmin: false,
    isAbschnittskommandoMitglied: false,
    isDrohnengruppeMember: false,
    droneGroupId: null,
    droneGroupRole: null,
    ...overrides,
  };
}

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { name: `${RUN}-org`, nummer: `${RUN}-org`, type: 'FEUERWEHR' } })).id;
  otherOrgId = (await prisma.organization.create({ data: { name: `${RUN}-other`, nummer: `${RUN}-other`, type: 'FEUERWEHR' } })).id;
  targetId = (
    await prisma.user.create({
      data: { email: `${RUN}-t@example.local`, passwordHash: 'x', firstName: 'T', lastName: 'T', homeOrganizationId: orgId },
    })
  ).id;
  bezirksAdminTargetId = (
    await prisma.user.create({
      data: { email: `${RUN}-b@example.local`, passwordHash: 'x', firstName: 'B', lastName: 'B', homeOrganizationId: orgId, isBezirksAdmin: true },
    })
  ).id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [targetId, bezirksAdminTargetId] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
});

describe('ical-token-access', () => {
  it('Bezirksadmin sieht "kein Link" und kann einen erzeugen/erneuern', async () => {
    const admin = actor({ isBezirksAdmin: true });
    expect(await readIcalTokenAs(admin, targetId)).toBeNull();
    const first = await regenerateIcalTokenAs(admin, targetId);
    expect(first.https).toMatch(/\/kalender\/ics\/u\/[A-Za-z0-9_-]{43}$/);
    expect(first.webcal.startsWith('webcal://') || first.webcal.startsWith('webcal:')).toBe(true);
    const read = await readIcalTokenAs(admin, targetId);
    expect(read?.https).toBe(first.https);
    const second = await regenerateIcalTokenAs(admin, targetId);
    expect(second.https).not.toBe(first.https);
  });

  it('Feuerwehr-Admin der Heimatfeuerwehr des Ziels darf', async () => {
    const admin = actor({ feuerwehrAdminOrgIds: [orgId] });
    await expect(readIcalTokenAs(admin, targetId)).resolves.toBeDefined();
  });

  it('Admin einer fremden Feuerwehr darf nicht (Lesen und Erneuern)', async () => {
    const stranger = actor({ feuerwehrAdminOrgIds: [otherOrgId] });
    await expect(readIcalTokenAs(stranger, targetId)).rejects.toThrow();
    await expect(regenerateIcalTokenAs(stranger, targetId)).rejects.toThrow();
  });

  it('ein normales Mitglied darf nicht', async () => {
    await expect(readIcalTokenAs(actor(), targetId)).rejects.toThrow();
  });

  it('ein Feuerwehr-Admin darf den Link eines Bezirksadmins nicht verwalten', async () => {
    const admin = actor({ feuerwehrAdminOrgIds: [orgId] });
    await expect(readIcalTokenAs(admin, bezirksAdminTargetId)).rejects.toThrow();
  });

  it('unbekanntes Ziel -> Fehler "Benutzer nicht gefunden."', async () => {
    await expect(readIcalTokenAs(actor({ isBezirksAdmin: true }), 'gibt-es-nicht')).rejects.toThrow('Benutzer nicht gefunden.');
  });
});
```

Run: `npx vitest run --config vitest.db.config.ts src/lib/calendar/ical-token-access.db.test.ts`
Expected: FAIL (Modul fehlt).

- [ ] **Step 2: Zugriffsfunktionen**

`src/lib/calendar/ical-token-access.ts`:

```ts
import { prisma } from '@/lib/db/prisma';
import { assertPermission, canManageUserRecord } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';
import { buildIcalUrls } from './ical-token';
import { getIcalToken, regenerateIcalToken } from './ical-token-store';

export type AdminIcalInfo = { https: string; webcal: string; createdAt: string | null } | null;

async function loadManagedTarget(currentUser: SessionUser, targetUserId: string) {
  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, homeOrganizationId: true, isBezirksAdmin: true, isBezirksDrohnenAdmin: true },
  });
  if (!target) throw new Error('Benutzer nicht gefunden.');
  assertPermission(canManageUserRecord(currentUser, target));
  return target;
}

/** Liest den iCAL-Link eines Benutzers (nur im eigenen Verwaltungsbereich, siehe canManageUserRecord). */
export async function readIcalTokenAs(currentUser: SessionUser, targetUserId: string): Promise<AdminIcalInfo> {
  const target = await loadManagedTarget(currentUser, targetUserId);
  const info = await getIcalToken(target.id);
  if (!info) return null;
  return { ...buildIcalUrls(info.token), createdAt: info.createdAt.toISOString() };
}

/** Erzeugt/erneuert den Link. Der bisherige Link liefert danach 404 (Fehlerfall oder Weitergabe). */
export async function regenerateIcalTokenAs(
  currentUser: SessionUser,
  targetUserId: string,
): Promise<NonNullable<AdminIcalInfo>> {
  const target = await loadManagedTarget(currentUser, targetUserId);
  const info = await regenerateIcalToken(target.id);
  return { ...buildIcalUrls(info.token), createdAt: info.createdAt.toISOString() };
}
```

- [ ] **Step 3: DB-Test grün**

Run: `npx vitest run --config vitest.db.config.ts src/lib/calendar/ical-token-access.db.test.ts`
Expected: PASS (6 Tests). (`AUTH_URL` kann in `.env` leer sein → `https` beginnt dann mit `/kalender/…`; der Test prüft deshalb nur das Ende per Regex. Für `webcal` ist die Prüfung auf `webcal:` bewusst tolerant.)

- [ ] **Step 4: Server-Action-Wrapper**

`src/app/(app)/admin/benutzer/ical-actions.ts`:

```ts
'use server';

import { requireUser } from '@/lib/auth/session';
import { readIcalTokenAs, regenerateIcalTokenAs, type AdminIcalInfo } from '@/lib/calendar/ical-token-access';

function messageOf(error: unknown): string {
  // ForbiddenError (außerhalb des eigenen Verwaltungsbereichs) und "Benutzer nicht gefunden." sind für Admins lesbar.
  return error instanceof Error && error.message ? error.message : 'Keine Berechtigung.';
}

export async function getIcalLinkForUser(userId: string): Promise<{ error?: string; info?: AdminIcalInfo }> {
  const currentUser = await requireUser();
  try {
    return { info: await readIcalTokenAs(currentUser, userId) };
  } catch (error) {
    return { error: messageOf(error) };
  }
}

export async function regenerateIcalLinkForUser(
  userId: string,
): Promise<{ error?: string; info?: NonNullable<AdminIcalInfo> }> {
  const currentUser = await requireUser();
  try {
    return { info: await regenerateIcalTokenAs(currentUser, userId) };
  } catch (error) {
    return { error: messageOf(error) };
  }
}
```

- [ ] **Step 5: UI im `UserFormSheet`**

(a) Import ergänzen (neben dem `actions`-Import, ca. Zeile 30):

```tsx
import { getIcalLinkForUser, regenerateIcalLinkForUser } from '@/app/(app)/admin/benutzer/ical-actions';
import type { AdminIcalInfo } from '@/lib/calendar/ical-token-access';
```

(b) State + Laden + Handler in der Komponente (direkt nach `async function handleRevokeMcp() { … }`):

```tsx
  // iCAL-Link: wird nur für den einen geöffneten Benutzer nachgeladen (nicht in den Listenzeilen).
  const [icalInfo, setIcalInfo] = useState<AdminIcalInfo | undefined>(undefined); // undefined = lädt noch
  const [icalError, setIcalError] = useState<string | null>(null);
  const [icalPending, setIcalPending] = useState(false);
  const icalTargetId = mode === 'edit' && open ? target?.id : undefined;

  useEffect(() => {
    if (!icalTargetId) return;
    let cancelled = false;
    setIcalInfo(undefined);
    setIcalError(null);
    getIcalLinkForUser(icalTargetId).then((result) => {
      if (cancelled) return;
      if (result.error) setIcalError(result.error);
      else setIcalInfo(result.info ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [icalTargetId]);

  async function handleRegenerateIcal() {
    if (!target) return;
    if (icalInfo && !window.confirm('Der bisherige Link funktioniert danach nicht mehr. Wirklich neu generieren?')) return;
    setIcalPending(true);
    try {
      const result = await regenerateIcalLinkForUser(target.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      setIcalInfo(result.info ?? null);
      toast.success('Neuer iCAL-Link erzeugt.');
    } catch {
      toast.error('Der iCAL-Link konnte nicht erneuert werden.');
    } finally {
      setIcalPending(false);
    }
  }
```

(c) JSX: direkt **vor** `{serverError && <p className="text-sm text-danger">{serverError}</p>}` einfügen:

```tsx
                {mode === 'edit' && target && (
                  <section>
                    <SectionLabel>iCAL-Link</SectionLabel>
                    <div className="rounded-lg border border-line">
                      <div className="flex flex-col gap-2 px-3.5 py-3">
                        {icalError ? (
                          <p className="text-[13px] text-danger">{icalError}</p>
                        ) : icalInfo === undefined ? (
                          <p className="text-[13px] text-ink-muted">Lädt…</p>
                        ) : icalInfo ? (
                          <>
                            <div className="flex items-start gap-2">
                              <p className="flex-1 break-all rounded-md border border-line bg-surface-sunken px-3 py-2 text-[13px] text-ink">
                                {icalInfo.https}
                              </p>
                              <CopyLinkButton text={icalInfo.https} />
                            </div>
                            {icalInfo.createdAt && (
                              <p className="text-[13px] text-ink-muted">
                                Erstellt am {new Date(icalInfo.createdAt).toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' })}
                              </p>
                            )}
                          </>
                        ) : (
                          <p className="text-[13px] text-ink-muted">Dieses Mitglied hat noch keinen persönlichen iCAL-Link.</p>
                        )}
                        <p className="text-[13px] text-ink-muted">
                          Bei Austritt den Zugang <strong>deaktivieren</strong> (nicht löschen): Der Link liefert dann einen
                          leeren Kalender und die Kalender-App räumt ihre Einträge selbst weg. Bei „Benutzer löschen" ist der
                          Link sofort ungültig, die Kalender-App behält aber ihre bisherigen Einträge.
                        </p>
                        <div>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={icalPending || icalInfo === undefined || Boolean(icalError)}
                            onClick={handleRegenerateIcal}
                          >
                            {icalInfo === null ? 'Link erzeugen' : 'Neu generieren'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  </section>
                )}

```

(`SectionLabel`, `CopyLinkButton`, `Button`, `toast`, `useEffect`, `useState` sind in der Datei bereits importiert bzw. definiert; falls `SectionLabel` nicht existiert, den Namen aus dem Abschnitt „KI-Zugriff (MCP)" übernehmen – dort wird er verwendet.)

- [ ] **Step 6: Typecheck + Build**

Run: `npx tsc --noEmit && npm run build`
Expected: keine Fehler.

- [ ] **Step 7: Sichtprüfung im Browser (lokal)**

Dev-Server, als lokaler Bezirksadmin `/admin/benutzer?edit=<userId>` öffnen: Abschnitt „iCAL-Link" zeigt „noch keinen Link" → „Link erzeugen" → URL + Kopieren; „Neu generieren" fragt nach, danach neue URL. Ergebnis zusätzlich per curl der beiden Links belegen (alter 404, neuer 200). Bei fehlender Hydration des Browser-Tools: Aktionen per DB/DB-Test belegt und offen sagen.

---

### Task 8: Dokumentation, Datenschutz, Gesamtverifikation

**Files:**
- Modify: `src/components/calendar/CLAUDE.md` (Abschnitt „Outbound .ics subscribe links…" + Liste der Sichtbarkeits-Stellen)
- Modify: `CLAUDE.md` (Wurzel: Liste der duplizierten Sichtbarkeits-Stellen)
- Modify: `src/app/datenschutz/page.tsx`

- [ ] **Step 1: Kalender-Doku ergänzen**

In `src/components/calendar/CLAUDE.md` direkt **nach** dem Absatz, der mit „**Outbound .ics subscribe links — UI removed (security concern), backend routes still live.**" beginnt und vor „Formerly, that same card also documented:" endet (also nach dessen Ende, vor `**Kalender-Ort-Auftrag.md …**`), einen neuen Absatz einfügen:

```markdown
**Persönliche iCAL-Links (2026-12-08, ersetzt die entfernten Org-Links für Mitglieder)** — jedes Mitglied kann unter
`/profile/ical` (Profilmenü „Persönliche iCAL URL") einen eigenen Abo-Link erzeugen; Admins sehen/erneuern ihn im
`UserFormSheet` (Abschnitt „iCAL-Link", Benutzerverwaltung). Das ist die bewusst **widerrufbare** Antwort auf die oben
dokumentierte Sicherheitssorge (Token-in-URL ohne Rotation): `User.icalToken` (256 Bit, Klartext, weil die App ihn wieder
anzeigen muss) + `icalTokenCreatedAt`; Route `kalender/ics/u/[token]/route.ts`, Logik in `src/lib/calendar/user-feed.ts`.
Design/Begründung: `docs/superpowers/specs/2026-12-08-persoenliche-ical-links-design.md`.
- **Zweck ist der Entzug bei Austritt:** deaktivierter oder selbst gelöschter Benutzer (`isActive = false`, Token bleibt
  gespeichert) -> HTTP 200 mit gültigem, **leerem** Kalender „APP-17 – Zugang beendet", damit Kalender-Apps ihre Einträge
  beim nächsten Abruf selbst entfernen; Reaktivierung stellt den Feed wieder her. Unbekanntes Token (auch nach „Neu
  generieren" oder hartem `deleteUser`) -> 404, was Apps als Fehler zeigen, aber alte Einträge **behalten**. Deshalb
  Austritt = **deaktivieren, nicht löschen** (Hinweis steht im Admin-Abschnitt).
- **Terminumfang = Kalenderseite**, nicht die alten Org-Feeds: `buildUserEventsWhere` spiegelt den Query von
  `kalender/page.tsx` (eigene Heimat-Org, abschnittsweit, bezirksweit, Drohnengruppe nur mit `canViewDroneModule`),
  `isVisibleInUserFeed` den dortigen Nachfilter, `isHiddenBySondergruppeFilter` den Client-Filter in
  `kalender-with-layers.tsx` (leere `ausgeblendeteSondergruppenIds` = alle **aktiven** Sondergruppen ausgeblendet, sonst
  genau die genannten). Ebenen-Schalter (Meine Feuerwehr/Abschnitt/Bezirk/Drohnengruppe) sind nur clientseitig und
  wirken **nicht** auf den Feed. Fenster: 90 Tage Rückblick. **Siebte Stelle der duplizierten Sichtbarkeitsregel** (siehe
  Wurzel-CLAUDE.md): ändert sich die Regel, `user-feed.ts` mitziehen — `user-feed.db.test.ts` ist der Paritäts-Test.
- Die Route baut die Rechte bei jedem Abruf live aus der DB (`findUserWithRelationsById` + `buildSessionUser`), nie aus
  einem Cache: Filter-/Drohnengruppen-Änderungen gelten ab dem nächsten Abruf der Kalender-App (Antwort `no-store`,
  Kalender-TTL 1 h; die tatsächliche Abrufhäufigkeit bestimmt die App).
- Admin-Zugriff nur über `readIcalTokenAs`/`regenerateIcalTokenAs` (`src/lib/calendar/ical-token-access.ts`, Prüfung
  `canManageUserRecord`); der Token wird nur für den einen geöffneten Benutzer nachgeladen, nie in Listenzeilen.
```

- [ ] **Step 2: Wurzel-CLAUDE.md – Stellenliste**

In `CLAUDE.md` im Abschnitt „Event visibility for `category === 'ALLGEMEIN'`…" ist die Liste der Aufrufstellen mit „…`lib/dashboard/data.ts`'s `getDashboardEvents` (a sixth call site, …) — this list is exhaustive as of that fix, keep it current)". Direkt dahinter (vor „`canViewEvent` branches on `event.category` first:") per Edit ergänzen:

```
 A seventh duplicate is `lib/calendar/user-feed.ts` (`buildUserEventsWhere`/`isVisibleInUserFeed`), the query behind the
 personal iCAL link `kalender/ics/u/[token]` (see `src/components/calendar/CLAUDE.md`) — it mirrors `kalender/page.tsx` and
 is guarded by `user-feed.db.test.ts`.
```

(Den exakten Anknüpfungstext vorher mit Grep prüfen: `grep -n "keep it current" CLAUDE.md`.)

- [ ] **Step 3: Datenschutz-Seite**

In `src/app/datenschutz/page.tsx` die Zeile

```tsx
          <li>Technische Daten: Push-Benachrichtigungs-Endpunkte (nur bei aktivierter Benachrichtigungsfunktion), Zeitpunkt der letzten Anmeldung.</li>
```

ersetzen durch:

```tsx
          <li>Technische Daten: Push-Benachrichtigungs-Endpunkte (nur bei aktivierter Benachrichtigungsfunktion), Zeitpunkt der letzten Anmeldung, auf Wunsch ein persönlicher Kalender-Abo-Link (iCAL), über den deine Termine in einer Kalender-App abrufbar sind; der Link lässt sich jederzeit erneuern und wird bei Austritt gesperrt.</li>
```

- [ ] **Step 4: Gesamtverifikation**

Run (jeweils bis Exit 0 / grün):

```bash
npx tsc --noEmit
npm test
npx vitest run --config vitest.db.config.ts src/lib/calendar src/app/\(app\)/kalender
npm run build
```

Expected: Typecheck ohne Fehler; alle Unit-Tests grün; alle DB-Tests (nur lokale DB!) grün; Build erfolgreich. Anschließend `git status` zeigen: neue/geänderte Dateien nur aus diesem Plan (plus die bekannten, nie zu committenden `android/…`-Änderungen und die Spec); **nichts committen**.

- [ ] **Step 5: Abschlussbericht und Deploy-Hinweis**

Dem Nutzer berichten: was fertig und belegt ist (mit Testausgaben), was nur code-reviewt ist (z. B. Browser-Klicks ohne Hydration). Deploy-Befehle **aus `docker/README.md` und der Merk-Notiz** (nicht aus dem Gedächtnis) nennen: DEV `cd /opt/app-177-dev` → `git pull` → `docker compose -p app177-dev -f docker/docker-compose.staging.yml --env-file .env up -d --build`; danach PROD erst nach DEV-Test (mit `./docker/backup.sh` vorab wegen Migration). Die Migration `20261208110000_user_ical_token` läuft beim Container-Start automatisch (`entrypoint.sh`). Test auf DEV: Link erzeugen, in Google/Apple Kalender abonnieren, Benutzer deaktivieren → nach dem nächsten Abruf leerer Kalender.

---

## Selbstprüfung (Spec-Abdeckung)

| Spec-Anforderung | Task |
|---|---|
| Token-Spalten, unique, 256 Bit, Klartext | 1, 2 |
| Route `/kalender/ics/u/[token]`, öffentlich ohne Middleware-Änderung | 5 (Global Constraints) |
| 404 unbekannt / 200 leer bei inaktiv / Reaktivierung | 5 |
| Terminumfang wie Kalenderseite inkl. Drohnengruppe, Nachfilter | 4 |
| Sondergruppen-Opt-in/explizit/neue Gruppen/inaktive | 4 |
| 90-Tage-Fenster, no-store, TTL 1 h | 3, 4, 5 |
| Mitglieder-Seite „Erstelle iCAL URL", https + webcal, Kopieren, Neu generieren mit Warnung | 6 |
| Profilmenü-Eintrag | 6 |
| Admin: URL sehen, Neu generieren (erzeugt auch), Berechtigung `canManageUserRecord`, Token nur für geöffneten Benutzer | 7 |
| Hinweis „deaktivieren statt löschen" | 7 (UI), 8 (Doku) |
| Neu generieren → alter Link 404 | 5, 2 |
| Selbst-Löschung behält Token → leerer Feed | 5 (`isActive=false`-Fall; `anonymize` setzt `isActive=false`, Token bleibt unangetastet — Zeile in `anonymize.ts` nicht ändern) |
| Parität zur Kalenderseite | 4 (DB-Test) |
| Doku (Kalender-CLAUDE.md, Wurzel-CLAUDE.md, Datenschutz) | 8 |

Typkonsistenz: `IcalTokenInfo`/`AdminIcalInfo`, `regenerateIcalToken`/`regenerateIcalTokenAs`, `loadUserFeedEvents`, `buildUserEventsWhere(viewer, now)` heißen in allen Tasks gleich.
