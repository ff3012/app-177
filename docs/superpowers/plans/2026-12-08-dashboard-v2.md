# Dashboard Feuerwehrhaus V2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zwei je Feuerwehr schaltbare Module (Schwarzes Brett, Diensteinteilung) für die linke Spalte des Dashboards `/dashboard/[token]`, gepflegt in `/admin/heimatfeuerwehr`, dazu kompaktere Termin-Zeilen.

**Architecture:** Neue Spalten an `Organization` (zwei Schalter, Brett-JSON + Änderungsvermerk) und ein neues Modell `MonthlyDuty` (je Feuerwehr und Monat zwei Freitextfelder). Reine Logik (Monatsfenster, Brett-Schema, Renderer) liegt in `src/lib/dashboard/`; Speichern läuft über `...As(user, …)`-Funktionen (testbar ohne Sitzung), die Server Actions sind dünne Wrapper. Das Brett wird als Tiptap-JSON gespeichert, serverseitig mit zod auf eine Allowlist geprüft und von einem eigenen Renderer in React-Elemente übersetzt (kein HTML-String, kein `dangerouslySetInnerHTML`). Das Dashboard rendert drei Layout-Fälle in Spalte 1.

**Tech Stack:** Next.js 15 App Router (Server Actions), Prisma/PostgreSQL, zod 3.25, React 19, Tailwind 3.4, shadcn/ui (Verwaltung), neu: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit` (3.35.x), vitest (`npm test` / `npm run test:db`).

## Global Constraints

Aus der Spec `docs/superpowers/specs/2026-12-08-dashboard-v2-schwarzes-brett-diensteinteilung-design.md` und den Projektregeln. Jede Aufgabe erfüllt sie implizit:

- UI-Texte, Fehlermeldungen und Kommentare auf **Deutsch**; Code-Bezeichner wie in der jeweiligen Datei (Modell `Organization`, nicht `FireDepartment`).
- **Niemals committen oder pushen**, außer der Nutzer fordert es ausdrücklich an. Es gibt deshalb **keine Commit-Schritte**; Dateien nur in der Arbeitskopie ändern. Nie `git add -A`; nie `android/`, `AGENTS.md`, `docs/agents/`, `.superpowers/` anfassen oder committen. Die drei bereits geänderten `android/`-Dateien bleiben unberührt.
- Migration **von Hand schreiben** (nie `prisma migrate dev`/`reset`, nie `prisma format`); lokal mit `npm run db:deploy` anwenden, mit `prisma migrate diff` gegen das Schema prüfen. Nie secrets ausgeben, nie `bash -x`.
- Tests: Unit mit `npx vitest run <datei>` (nur `src/**/*.test.ts`, **keine `.test.tsx`**); DB-Tests nur gegen die **lokale** DB (`npx vitest run --config vitest.db.config.ts <datei>`), Fixtures mit `RUN`-Präfix, Aufräumen in `afterAll`. Typecheck: `npx tsc --noEmit`. Kein `npm run lint` (existiert nicht nutzbar).
- Beide Module: pro Feuerwehr, Default **aus**. Abschalten ändert **nur** das Flag; Brett-Text und Monatseinträge bleiben gespeichert. Leere Strings beim Speichern trimmen und zu `null` normalisieren.
- Brett: Tiptap-Dokument (JSON), erlaubt nur `doc`, `paragraph`, `heading` (nur `level: 3`), `bulletList`, `listItem`, `text` mit Marks `bold`/`italic`. **Max. 600 Zeichen** (Textknoten, ohne Formatierung/Trenner; eine gemeinsame Zählfunktion für Editor und Server).
- Diensteinteilung: `month` = "YYYY-MM" in **Europe/Vienna**; bearbeitbar nur aktueller Monat + die zwei folgenden; zwei Felder je **max. 80 Zeichen**; österreichische Monatsnamen ("Jänner").
- Rechte: jede Server Action prüft `canManageHeimatfeuerwehrFor(user, organizationId)` selbst und validiert serverseitig neu.
- Dashboard: öffentlich, read-only, **keine Server Action** auf der Route, keine HTML-Ausgabe aus Nutzerdaten. Nirgends Text unter 14 px. Der Datumsblock der Termin-Zeile bleibt **unverändert** (Tag, Wochentag, Monatskürzel, Breite 74 px, Tag 40 px).
- Brett-Fall: max. 5 Termine; Brett nimmt die Resthöhe mit 36-px-Verlauf, kein Scrollen; Diensteinteilung: zwei Kacheln, leeres Feld → Kachel entfällt, beide leer → Block entfällt. "Aktiv" = Schalter an **und** Inhalt vorhanden.
- Neue Umgebungsvariablen: keine. Keine Cron-/Compose-Änderung.
- Nicht Teil dieses Plans: Bilder/Links/Farben/Tabellen im Brett, Versionsverlauf, Anzeige in der Mitglieder-App, Auswahl der Diensteinteilung aus Benutzern.

---

## Dateiübersicht

| Datei | Aktion | Verantwortung |
|---|---|---|
| `prisma/schema.prisma` | ändern | neue `Organization`-Felder, Relation, Modell `MonthlyDuty` |
| `prisma/migrations/20261208150000_dashboard_v2_module/migration.sql` | neu | additive Migration |
| `src/lib/heimatfeuerwehr/features.ts` | ändern | `getOrganizationFeatures` erweitert, neu `setOrganizationFeatureAs`, Typ `OrganizationFeatureKey` |
| `src/lib/heimatfeuerwehr/features.db.test.ts` | neu | DB-Test der Schalter |
| `src/app/(app)/admin/heimatfeuerwehr/actions.ts` | ändern | `setOrganizationFeature` als Wrapper; neu `saveBulletinBoard`, `saveMonthlyDuty` |
| `src/app/(app)/admin/heimatfeuerwehr/feature-toggle-row.tsx` | ändern | Typ von `feature` |
| `src/app/(app)/admin/heimatfeuerwehr/funktionen-card.tsx` | ändern | zwei neue Zeilen + Slots für die Editoren |
| `src/app/(app)/admin/heimatfeuerwehr/page.tsx` | ändern | Daten laden, Slots füllen |
| `src/lib/dashboard/duty-months.ts` (+ `.test.ts`) | neu | Monatslogik (rein) |
| `src/lib/dashboard/bulletin-doc.ts` (+ `.test.ts`) | neu | Schema, Zählung, Leer-Prüfung (rein) |
| `src/lib/dashboard/bulletin-render.tsx` (+ `bulletin-render.test.ts`) | neu | Renderer JSON → React |
| `src/lib/dashboard/bulletin-paste.ts` (+ `.test.ts`) | neu | Paste-Normalisierung (rein) |
| `src/lib/dashboard/module-store.ts` (+ `.db.test.ts`) | neu | Speichern/Lesen von Brett und Monatsdiensten |
| `src/app/(app)/admin/heimatfeuerwehr/monthly-duties-form.tsx` | neu | Monats-Chips + Felder (Client) |
| `src/app/(app)/admin/heimatfeuerwehr/bulletin-board-editor.tsx` | neu | Tiptap-Editor (Client) |
| `src/app/globals.css` | ändern | Dashboard-Klassen, Editor-Styles |
| `src/components/dashboard/height-fitted-list.tsx` | ändern | optionale Prop `gap` |
| `src/components/dashboard/event-row.tsx` | neu | kompakte Termin-Zeile |
| `src/components/dashboard/bulletin-board.tsx` | neu | Brett-Karte (Server) |
| `src/components/dashboard/monthly-duties.tsx` | neu | Kacheln (Server) |
| `src/app/dashboard/[token]/page.tsx` | ändern | Spalte 1 mit drei Fällen |
| `src/app/dashboard/CLAUDE.md`, `src/app/(app)/meine-feuerwehr/CLAUDE.md`, `CLAUDE.md` | ändern | Doku |

Gemeinsame Typen/Signaturen, auf die spätere Aufgaben bauen:

```ts
// src/lib/dashboard/duty-months.ts
export const DUTY_MONTH_PATTERN: RegExp;
export function currentMonthVienna(now?: Date): string;          // "2026-12"
export function allowedDutyMonths(now?: Date): string[];          // [aktuell, +1, +2]
export function isAllowedDutyMonth(month: string, now?: Date): boolean;
export function monthLabel(month: string): string;                // "Jänner 2027"

// src/lib/dashboard/bulletin-doc.ts
export const BULLETIN_MAX_CHARS = 600;
export type BulletinDoc = /* zod-inferiert */;
export function parseBulletinDoc(input: unknown): { ok: true; doc: BulletinDoc } | { ok: false; error: string };
export function countBulletinChars(doc: unknown): number;
export function isBulletinEmpty(doc: unknown): boolean;

// src/lib/dashboard/bulletin-render.tsx
export interface BulletinClassNames { h3?: string; p?: string; ul?: string; li?: string; strong?: string; em?: string }
export function renderBulletinDoc(doc: unknown, classNames?: BulletinClassNames): ReactNode[];

// src/lib/dashboard/bulletin-paste.ts
export function normalizePastedHtml(html: string): string;

// src/lib/heimatfeuerwehr/features.ts
export type OrganizationFeatureKey = 'ATEMSCHUTZ' | 'FACEBOOK' | 'BULLETIN_BOARD' | 'MONTHLY_DUTIES';
export async function setOrganizationFeatureAs(user: SessionUser, organizationId: string, feature: OrganizationFeatureKey, enabled: boolean): Promise<{ error?: string }>;

// src/lib/dashboard/module-store.ts
export interface SaveResult { error?: string }
export interface MonthlyDutyValues { vehicleCleaning: string; socialEvening: string }   // leer = ''
export async function saveBulletinBoardAs(user: SessionUser, organizationId: string, input: unknown): Promise<SaveResult>;   // input null = leeren
export async function saveMonthlyDutyAs(user: SessionUser, input: { organizationId: string; month: string; vehicleCleaning: string; socialEvening: string }, now?: Date): Promise<SaveResult>;
export async function getMonthlyDutiesForAdmin(organizationId: string, now?: Date): Promise<{ month: string; label: string; values: MonthlyDutyValues }[]>;
export async function getCurrentMonthlyDuty(organizationId: string, now?: Date): Promise<{ vehicleCleaning: string | null; socialEvening: string | null } | null>;
```

---

### Task 1: Datenmodell, Migration und Funktionsschalter

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261208150000_dashboard_v2_module/migration.sql`
- Modify: `src/lib/heimatfeuerwehr/features.ts`
- Create: `src/lib/heimatfeuerwehr/features.db.test.ts`
- Modify: `src/app/(app)/admin/heimatfeuerwehr/actions.ts` (Funktion `setOrganizationFeature`, ca. Zeile 588)
- Modify: `src/app/(app)/admin/heimatfeuerwehr/feature-toggle-row.tsx`
- Modify: `src/app/(app)/admin/heimatfeuerwehr/funktionen-card.tsx`
- Modify: `src/app/(app)/admin/heimatfeuerwehr/page.tsx`

**Interfaces:**
- Consumes: bestehende `canManageHeimatfeuerwehrFor`, `assertPermission`, `requireUser`, `prisma`, `SessionUser` (`@/types/next-auth`).
- Produces: `OrganizationFeatureKey`, `setOrganizationFeatureAs`, erweitertes `getOrganizationFeatures` (`{ atemschutz, facebook, bulletinBoard, monthlyDuties }`), Prisma-Felder/Modell `MonthlyDuty` (Felder siehe Schritt 1), `FunktionenCard`-Props `featureBulletinBoard`, `featureMonthlyDuties`, `bulletinSlot?`, `dutiesSlot?`.

- [ ] **Step 1: Schema erweitern**

In `prisma/schema.prisma` im Modell `Organization` direkt nach `featuresUpdatedByName String?` einfügen:

```prisma
  // Dashboard V2 (Spec 2026-12-08): zwei weitere Funktionsschalter und der Inhalt des Schwarzen Bretts.
  // bulletinBoard = Tiptap-Dokument (JSON), per zod auf eine Allowlist geprüft (lib/dashboard/bulletin-doc.ts).
  featureBulletinBoard  Boolean   @default(false)
  featureMonthlyDuties  Boolean   @default(false)
  bulletinBoard         Json?
  bulletinUpdatedAt     DateTime?
  bulletinUpdatedByName String?
  monthlyDuties         MonthlyDuty[]
```

Direkt hinter das `Organization`-Modell (nach dessen schließender `}`) das neue Modell setzen:

```prisma
/// Diensteinteilung (Dashboard V2): je Feuerwehr und Monat zwei Freitextfelder, Monat = "YYYY-MM" (Europe/Vienna).
model MonthlyDuty {
  id              String       @id @default(cuid())
  organizationId  String
  organization    Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  month           String
  vehicleCleaning String?      @db.VarChar(80)
  socialEvening   String?      @db.VarChar(80)
  updatedAt       DateTime     @updatedAt

  @@unique([organizationId, month])
}
```

- [ ] **Step 2: Migration von Hand schreiben**

Datei `prisma/migrations/20261208150000_dashboard_v2_module/migration.sql`:

```sql
-- Dashboard V2: Schwarzes Brett + Diensteinteilung (rein additiv, Bestandswehren unverändert: beide Schalter aus).
ALTER TABLE "Organization"
  ADD COLUMN "featureBulletinBoard" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "featureMonthlyDuties" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "bulletinBoard" JSONB,
  ADD COLUMN "bulletinUpdatedAt" TIMESTAMP(3),
  ADD COLUMN "bulletinUpdatedByName" TEXT;

CREATE TABLE "MonthlyDuty" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "vehicleCleaning" VARCHAR(80),
    "socialEvening" VARCHAR(80),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlyDuty_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MonthlyDuty_organizationId_month_key" ON "MonthlyDuty"("organizationId", "month");

ALTER TABLE "MonthlyDuty" ADD CONSTRAINT "MonthlyDuty_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
```

- [ ] **Step 3: Anwenden und prüfen (nur lokale DB)**

Run:
```
npm run db:deploy
npx prisma generate
set -a; . ./.env; set +a; npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --exit-code
```
Expected: `db:deploy` wendet die Migration an; der `migrate diff` meldet "No difference detected" (Exit 0). Weicht er ab, passt die SQL nicht zum Schema: SQL korrigieren (nie das Schema an die SQL anpassen, ohne Grund). `.env` nicht ausgeben.

- [ ] **Step 4: Failing DB-Test schreiben**

`src/lib/heimatfeuerwehr/features.db.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db/prisma';
import type { SessionUser } from '@/types/next-auth';
import { getOrganizationFeatures, setOrganizationFeatureAs } from './features';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `features-${Date.now()}`;
let orgId = '';
let otherOrgId = '';

function actor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'actor',
    email: 'a@example.local',
    name: 'Admin A',
    homeOrganizationId: orgId,
    homeOrganizationType: 'FEUERWEHR',
    secondaryOrganizationId: null,
    homeAbschnittOrganizationId: orgId,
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
});

afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
});

describe('Funktionsschalter Schwarzes Brett / Diensteinteilung', () => {
  it('beide Module sind für neue Feuerwehren aus', async () => {
    const features = await getOrganizationFeatures(orgId);
    expect(features.bulletinBoard).toBe(false);
    expect(features.monthlyDuties).toBe(false);
  });

  it('Feuerwehr-Admin schaltet beide Module ein und aus, Vermerk wird geschrieben', async () => {
    const admin = actor({ feuerwehrAdminOrgIds: [orgId] });
    expect(await setOrganizationFeatureAs(admin, orgId, 'BULLETIN_BOARD', true)).toEqual({});
    expect(await setOrganizationFeatureAs(admin, orgId, 'MONTHLY_DUTIES', true)).toEqual({});
    let features = await getOrganizationFeatures(orgId);
    expect(features.bulletinBoard).toBe(true);
    expect(features.monthlyDuties).toBe(true);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { featuresUpdatedByName: true } });
    expect(org.featuresUpdatedByName).toBe('Admin A');

    await setOrganizationFeatureAs(admin, orgId, 'BULLETIN_BOARD', false);
    features = await getOrganizationFeatures(orgId);
    expect(features.bulletinBoard).toBe(false);
    expect(features.monthlyDuties).toBe(true);
  });

  it('Abschalten löscht keine Daten', async () => {
    const admin = actor({ isBezirksAdmin: true });
    await prisma.organization.update({ where: { id: orgId }, data: { bulletinBoard: { type: 'doc', content: [{ type: 'paragraph' }] } } });
    await prisma.monthlyDuty.create({ data: { organizationId: orgId, month: '2026-12', vehicleCleaning: 'Gruppe 1' } });
    await setOrganizationFeatureAs(admin, orgId, 'BULLETIN_BOARD', false);
    await setOrganizationFeatureAs(admin, orgId, 'MONTHLY_DUTIES', false);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { bulletinBoard: true } });
    expect(org.bulletinBoard).not.toBeNull();
    expect(await prisma.monthlyDuty.count({ where: { organizationId: orgId } })).toBe(1);
  });

  it('ohne Recht für diese Feuerwehr: ForbiddenError, nichts geändert', async () => {
    const stranger = actor({ feuerwehrAdminOrgIds: [otherOrgId] });
    await expect(setOrganizationFeatureAs(stranger, orgId, 'BULLETIN_BOARD', true)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await getOrganizationFeatures(orgId)).bulletinBoard).toBe(false);
  });

  it('Facebook ohne Token lässt sich weiterhin nicht einschalten', async () => {
    const admin = actor({ isBezirksAdmin: true });
    const result = await setOrganizationFeatureAs(admin, orgId, 'FACEBOOK', true);
    expect(result.error).toMatch(/Zugangstoken/);
  });
});
```

- [ ] **Step 5: Test laufen lassen, muss fehlschlagen**

Run: `npx vitest run --config vitest.db.config.ts src/lib/heimatfeuerwehr/features.db.test.ts`
Expected: FAIL (`setOrganizationFeatureAs` fehlt / `bulletinBoard` nicht in `getOrganizationFeatures`).

- [ ] **Step 6: `features.ts` implementieren**

`src/lib/heimatfeuerwehr/features.ts` ersetzen durch:

```ts
import { prisma } from '@/lib/db/prisma';
import { assertPermission, canManageHeimatfeuerwehrFor } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';

export interface OrganizationFeatures {
  atemschutz: boolean;
  facebook: boolean;
  bulletinBoard: boolean;
  monthlyDuties: boolean;
}

export type OrganizationFeatureKey = 'ATEMSCHUTZ' | 'FACEBOOK' | 'BULLETIN_BOARD' | 'MONTHLY_DUTIES';

const FEATURE_COLUMN = {
  ATEMSCHUTZ: 'featureAtemschutz',
  FACEBOOK: 'featureFacebook',
  BULLETIN_BOARD: 'featureBulletinBoard',
  MONTHLY_DUTIES: 'featureMonthlyDuties',
} as const;

/**
 * Einzige Lesequelle für die Funktions-Flags (Funktionsschalter-Brief.md) - für Server
 * Actions/Routen, die die Organisation noch nicht ohnehin per `select` geladen haben. Seiten, die die
 * Organisation bereits laden (admin/heimatfeuerwehr, meine-feuerwehr, dashboard/[token]), ergänzen
 * stattdessen ihr bestehendes `select` um die feature*-Spalten und lesen direkt - ein
 * zusätzlicher Query-Roundtrip wäre dort unnötig.
 */
export async function getOrganizationFeatures(organizationId: string): Promise<OrganizationFeatures> {
  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { featureAtemschutz: true, featureFacebook: true, featureBulletinBoard: true, featureMonthlyDuties: true },
  });
  return {
    atemschutz: org.featureAtemschutz,
    facebook: org.featureFacebook,
    bulletinBoard: org.featureBulletinBoard,
    monthlyDuties: org.featureMonthlyDuties,
  };
}

/**
 * Schaltet ein Modul einer Feuerwehr ein oder aus (nur das Flag - Daten bleiben unangetastet) und vermerkt,
 * wer es wann geändert hat. Fachliche Fehler kommen als `{ error }` zurück, fehlendes Recht als ForbiddenError.
 */
export async function setOrganizationFeatureAs(
  user: SessionUser,
  organizationId: string,
  feature: OrganizationFeatureKey,
  enabled: boolean,
): Promise<{ error?: string }> {
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  if (feature === 'FACEBOOK' && enabled) {
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { facebookPageId: true, facebookPageAccessToken: true },
    });
    if (!org?.facebookPageId || !org.facebookPageAccessToken) {
      return { error: 'Ohne hinterlegtes Zugangstoken kann Facebook nicht aktiviert werden.' };
    }
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      [FEATURE_COLUMN[feature]]: enabled,
      featuresUpdatedAt: new Date(),
      featuresUpdatedByName: user.name,
    },
  });
  return {};
}
```

- [ ] **Step 7: Server Action als Wrapper**

In `actions.ts` die Funktion `setOrganizationFeature` (Zeilen ca. 588-618) ersetzen durch:

```ts
export async function setOrganizationFeature(
  organizationId: string,
  feature: OrganizationFeatureKey,
  enabled: boolean,
): Promise<FeatureToggleState> {
  const user = await requireUser();
  const result = await setOrganizationFeatureAs(user, organizationId, feature, enabled);
  if (result.error) return { error: result.error };

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
  return {};
}
```

Den Import `import { getOrganizationFeatures } from '@/lib/heimatfeuerwehr/features';` (Zeile 13) ersetzen durch `import { getOrganizationFeatures, setOrganizationFeatureAs, type OrganizationFeatureKey } from '@/lib/heimatfeuerwehr/features';` (der bisherige Import wird weiter von anderen Actions in der Datei genutzt; mit `grep -n getOrganizationFeatures` prüfen, nichts entfernen, was noch gebraucht wird).

- [ ] **Step 8: Toggle-Zeile und Karte**

`feature-toggle-row.tsx`: `feature: 'ATEMSCHUTZ' | 'FACEBOOK';` (Zeile 21) → `feature: OrganizationFeatureKey;` und oben `import type { OrganizationFeatureKey } from '@/lib/heimatfeuerwehr/features';`.

`funktionen-card.tsx`: `import type { ReactNode } from 'react';` ergänzen, zu `FunktionenCardProps` hinzufügen:

```ts
  featureBulletinBoard: boolean;
  featureMonthlyDuties: boolean;
  /** Bearbeitungsbereich direkt unter der Zeile; wird nur gerendert, wenn das Modul an ist. */
  bulletinSlot?: ReactNode;
  dutiesSlot?: ReactNode;
```

In der Funktionssignatur die vier neuen Props destrukturieren und nach der Facebook-`FeatureToggleRow` (vor dem schließenden `</div>`) einfügen:

```tsx
      <FeatureToggleRow
        organizationId={organizationId}
        feature="BULLETIN_BOARD"
        title="Schwarzes Brett Dashboard"
        description="Blendet einen kurzen Text (max. 600 Zeichen) für die Mannschaft auf dem Dashboard im Feuerwehrhaus ein."
        enabled={featureBulletinBoard}
        meta={updatedMeta}
        confirmTitle="Schwarzes Brett abschalten?"
        confirmDescription="Das Schwarze Brett verschwindet vom Dashboard im Feuerwehrhaus. Der Text bleibt gespeichert."
        confirmNote="Der Text bleibt erhalten und erscheint unverändert, sobald das Modul wieder aktiviert wird."
      />
      {featureBulletinBoard && bulletinSlot && <div className="px-6 pb-5">{bulletinSlot}</div>}

      <FeatureToggleRow
        organizationId={organizationId}
        feature="MONTHLY_DUTIES"
        title="Diensteinteilung Dashboard"
        description="Zeigt auf dem Dashboard, wer im laufenden Monat für Fahrzeugreinigung und Kameradschaftsabend verantwortlich ist."
        enabled={featureMonthlyDuties}
        meta={updatedMeta}
        confirmTitle="Diensteinteilung abschalten?"
        confirmDescription="Die Diensteinteilung verschwindet vom Dashboard im Feuerwehrhaus. Die Monatseinträge bleiben gespeichert."
        confirmNote="Alle Monatseinträge bleiben erhalten und erscheinen unverändert, sobald das Modul wieder aktiviert wird."
      />
      {featureMonthlyDuties && dutiesSlot && <div className="px-6 pb-5">{dutiesSlot}</div>}
```

- [ ] **Step 9: Seite verdrahten**

In `page.tsx` im `selectedOrgFull`-`select` (nach `featuresUpdatedByName: true,`) `featureBulletinBoard: true, featureMonthlyDuties: true,` ergänzen; im `<FunktionenCard …/>` nach `featureFacebook=…` die Props `featureBulletinBoard={selectedOrgFull.featureBulletinBoard}` und `featureMonthlyDuties={selectedOrgFull.featureMonthlyDuties}` setzen (Slots folgen in Task 4 und 5).

- [ ] **Step 10: Tests und Typen**

Run: `npx vitest run --config vitest.db.config.ts src/lib/heimatfeuerwehr/features.db.test.ts` → alle PASS.
Run: `npx tsc --noEmit` → keine Fehler.

---

### Task 2: Reine Dashboard-Logik (Monate, Brett-Schema, Renderer, Paste)

**Files:**
- Create: `src/lib/dashboard/duty-months.ts`, `src/lib/dashboard/duty-months.test.ts`
- Create: `src/lib/dashboard/bulletin-doc.ts`, `src/lib/dashboard/bulletin-doc.test.ts`
- Create: `src/lib/dashboard/bulletin-render.tsx`, `src/lib/dashboard/bulletin-render.test.ts`
- Create: `src/lib/dashboard/bulletin-paste.ts`, `src/lib/dashboard/bulletin-paste.test.ts`

**Interfaces:**
- Consumes: `zod`, `react`, `react-dom/server` (nur im Test).
- Produces: alle Signaturen aus der Tabelle "Gemeinsame Typen" oben für diese vier Dateien.

- [ ] **Step 1: Failing Test `duty-months.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { allowedDutyMonths, currentMonthVienna, DUTY_MONTH_PATTERN, isAllowedDutyMonth, monthLabel } from './duty-months';

describe('currentMonthVienna', () => {
  it('Monatswechsel um Mitternacht Wiener Zeit im Winter (UTC+1)', () => {
    expect(currentMonthVienna(new Date('2026-12-31T22:59:00Z'))).toBe('2026-12');
    expect(currentMonthVienna(new Date('2026-12-31T23:00:00Z'))).toBe('2027-01');
  });

  it('Monatswechsel um Mitternacht Wiener Zeit im Sommer (UTC+2)', () => {
    expect(currentMonthVienna(new Date('2026-06-30T21:59:00Z'))).toBe('2026-06');
    expect(currentMonthVienna(new Date('2026-06-30T22:00:00Z'))).toBe('2026-07');
  });

  it('Sommerzeit-Umstellung (29.03.2026 und 25.10.2026)', () => {
    expect(currentMonthVienna(new Date('2026-03-31T21:59:00Z'))).toBe('2026-03');
    expect(currentMonthVienna(new Date('2026-03-31T22:00:00Z'))).toBe('2026-04');
    expect(currentMonthVienna(new Date('2026-10-31T22:59:00Z'))).toBe('2026-10');
    expect(currentMonthVienna(new Date('2026-10-31T23:00:00Z'))).toBe('2026-11');
  });
});

describe('allowedDutyMonths', () => {
  it('aktueller Monat plus zwei Folgemonate, auch über den Jahreswechsel', () => {
    expect(allowedDutyMonths(new Date('2026-12-08T10:00:00Z'))).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(allowedDutyMonths(new Date('2026-05-15T10:00:00Z'))).toEqual(['2026-05', '2026-06', '2026-07']);
  });

  it('isAllowedDutyMonth lehnt Vergangenheit und Zukunft außerhalb des Fensters ab', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(isAllowedDutyMonth('2026-12', now)).toBe(true);
    expect(isAllowedDutyMonth('2027-02', now)).toBe(true);
    expect(isAllowedDutyMonth('2026-11', now)).toBe(false);
    expect(isAllowedDutyMonth('2027-03', now)).toBe(false);
  });
});

describe('monthLabel / Muster', () => {
  it('österreichische Monatsnamen', () => {
    expect(monthLabel('2027-01')).toBe('Jänner 2027');
    expect(monthLabel('2026-12')).toBe('Dezember 2026');
  });

  it('Muster akzeptiert nur YYYY-MM', () => {
    expect(DUTY_MONTH_PATTERN.test('2026-12')).toBe(true);
    expect(DUTY_MONTH_PATTERN.test('2026-13')).toBe(false);
    expect(DUTY_MONTH_PATTERN.test('2026-1')).toBe(false);
    expect(DUTY_MONTH_PATTERN.test('26-12')).toBe(false);
  });
});
```

- [ ] **Step 2: Test laufen lassen (FAIL), dann `duty-months.ts` schreiben**

Run: `npx vitest run src/lib/dashboard/duty-months.test.ts` → FAIL (Modul fehlt). Dann:

```ts
const MONTH_NAMES = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const VIENNA = 'Europe/Vienna';

export const DUTY_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "YYYY-MM" des Kalendermonats von `now` in Wiener Zeit - unabhängig von der Zeitzone des Prozesses. */
export function currentMonthVienna(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: VIENNA, year: 'numeric', month: '2-digit' }).formatToParts(now);
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  if (!year || !month) throw new Error('Wiener Monat konnte nicht bestimmt werden.');
  return `${year}-${month}`;
}

function addMonths(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Bearbeitbares Fenster der Diensteinteilung: aktueller Monat und die zwei folgenden. */
export function allowedDutyMonths(now: Date = new Date()): string[] {
  const current = currentMonthVienna(now);
  return [current, addMonths(current, 1), addMonths(current, 2)];
}

export function isAllowedDutyMonth(month: string, now: Date = new Date()): boolean {
  return allowedDutyMonths(now).includes(month);
}

/** "2027-01" → "Jänner 2027". */
export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return `${MONTH_NAMES[monthNumber - 1]} ${year}`;
}
```

Run: `npx vitest run src/lib/dashboard/duty-months.test.ts` → PASS.

- [ ] **Step 3: Failing Test `bulletin-doc.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { BULLETIN_MAX_CHARS, countBulletinChars, isBulletinEmpty, parseBulletinDoc } from './bulletin-doc';

const text = (value: string, marks?: { type: string }[]) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });
const doc = (...content: unknown[]) => ({ type: 'doc', content });

describe('parseBulletinDoc', () => {
  it('akzeptiert Absatz, Überschrift 3, Aufzählung (auch verschachtelt), Fett und Kursiv', () => {
    const input = doc(
      { type: 'heading', attrs: { level: 3 }, content: [text('Titel')] },
      { type: 'paragraph', content: [text('Normal '), text('fett', [{ type: 'bold' }]), text('kursiv', [{ type: 'italic' }])] },
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [{ type: 'paragraph', content: [text('Punkt')] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('Unterpunkt')] }] }] }],
          },
        ],
      },
      { type: 'paragraph' },
    );
    const result = parseBulletinDoc(input);
    expect(result.ok).toBe(true);
  });

  it.each([
    ['Überschrift Ebene 1', doc({ type: 'heading', attrs: { level: 1 }, content: [text('x')] })],
    ['Bild', doc({ type: 'image', attrs: { src: 'x' } })],
    ['Codeblock', doc({ type: 'codeBlock', content: [text('x')] })],
    ['Zitat', doc({ type: 'blockquote', content: [{ type: 'paragraph' }] })],
    ['nummerierte Liste', doc({ type: 'orderedList', content: [] })],
    ['Link-Mark', doc({ type: 'paragraph', content: [text('x', [{ type: 'link' }])] })],
    ['Unterstreichen-Mark', doc({ type: 'paragraph', content: [text('x', [{ type: 'underline' }])] })],
    ['harter Umbruch', doc({ type: 'paragraph', content: [{ type: 'hardBreak' }] })],
    ['kein doc als Wurzel', { type: 'paragraph' }],
    ['kein Objekt', 'text'],
    ['leeres doc', { type: 'doc', content: [] }],
  ])('lehnt ab: %s', (_label, input) => {
    expect(parseBulletinDoc(input).ok).toBe(false);
  });

  it('entfernt unbekannte Attribute statt sie zu speichern', () => {
    const result = parseBulletinDoc(doc({ type: 'paragraph', attrs: { onclick: 'x' }, content: [text('a')] }));
    expect(result.ok).toBe(true);
    if (result.ok) expect(JSON.stringify(result.doc)).not.toContain('onclick');
  });

  it('lehnt ein zu großes Dokument ab', () => {
    const huge = doc({ type: 'paragraph', content: [text('a'.repeat(30_000))] });
    expect(parseBulletinDoc(huge).ok).toBe(false);
  });
});

describe('Zählung', () => {
  it('zählt nur Text, ohne Formatierung und ohne Blocktrenner', () => {
    const input = doc(
      { type: 'heading', attrs: { level: 3 }, content: [text('abc')] },
      { type: 'paragraph', content: [text('de'), text('fg', [{ type: 'bold' }])] },
      { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('hi')] }] }] },
    );
    expect(countBulletinChars(input)).toBe(9);
  });

  it('zählt Emojis als ein Zeichen', () => {
    expect(countBulletinChars(doc({ type: 'paragraph', content: [text('a🚒')] }))).toBe(2);
  });

  it('isBulletinEmpty: kein Text oder nur Leerraum', () => {
    expect(isBulletinEmpty(doc({ type: 'paragraph' }))).toBe(true);
    expect(isBulletinEmpty(doc({ type: 'paragraph', content: [text('   ')] }))).toBe(true);
    expect(isBulletinEmpty(doc({ type: 'paragraph', content: [text(' x ')] }))).toBe(false);
  });

  it('Grenze ist 600', () => {
    expect(BULLETIN_MAX_CHARS).toBe(600);
  });
});
```

- [ ] **Step 4: Test laufen lassen (FAIL), dann `bulletin-doc.ts` schreiben**

Run: `npx vitest run src/lib/dashboard/bulletin-doc.test.ts` → FAIL. Dann:

```ts
import { z } from 'zod';

/** Höchstzahl Zeichen (Text ohne Formatierung), Spec 2026-12-08 §3.2. */
export const BULLETIN_MAX_CHARS = 600;
/** Schutz gegen absurd große/tiefe Dokumente, bevor zod rekursiv darüber läuft. */
const BULLETIN_MAX_JSON_LENGTH = 20_000;

const markSchema = z.object({ type: z.enum(['bold', 'italic']) });
const textSchema = z.object({ type: z.literal('text'), text: z.string(), marks: z.array(markSchema).optional() });
const paragraphSchema = z.object({ type: z.literal('paragraph'), content: z.array(textSchema).optional() });
const headingSchema = z.object({
  type: z.literal('heading'),
  attrs: z.object({ level: z.literal(3) }),
  content: z.array(textSchema).optional(),
});

type ParagraphNode = z.infer<typeof paragraphSchema>;
interface ListItemNode {
  type: 'listItem';
  content: Array<ParagraphNode | BulletListNode>;
}
interface BulletListNode {
  type: 'bulletList';
  content: ListItemNode[];
}

const bulletListSchema: z.ZodType<BulletListNode> = z.lazy(() =>
  z.object({ type: z.literal('bulletList'), content: z.array(listItemSchema).min(1) }),
);
const listItemSchema: z.ZodType<ListItemNode> = z.lazy(() =>
  z.object({ type: z.literal('listItem'), content: z.array(z.union([paragraphSchema, bulletListSchema])).min(1) }),
);

// zod entfernt unbekannte Schlüssel (kein .strict()): das gespeicherte Dokument enthält nur Erlaubtes.
const bulletinDocSchema = z.object({
  type: z.literal('doc'),
  content: z.array(z.union([paragraphSchema, headingSchema, bulletListSchema])).min(1),
});

export type BulletinDoc = z.infer<typeof bulletinDocSchema>;

export function parseBulletinDoc(input: unknown): { ok: true; doc: BulletinDoc } | { ok: false; error: string } {
  let size = 0;
  try {
    size = JSON.stringify(input)?.length ?? 0;
  } catch {
    return { ok: false, error: 'Ungültiger Inhalt.' };
  }
  if (size > BULLETIN_MAX_JSON_LENGTH) return { ok: false, error: 'Der Inhalt ist zu groß.' };
  const parsed = bulletinDocSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Ungültiger Inhalt: nur Text, Überschrift, Fett, Kursiv und Aufzählung sind erlaubt.' };
  return { ok: true, doc: parsed.data };
}

interface WalkNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
}

function collectText(node: unknown, out: string[]): void {
  if (node === null || typeof node !== 'object') return;
  const { type, text, content } = node as WalkNode;
  if (type === 'text' && typeof text === 'string') out.push(text);
  if (Array.isArray(content)) content.forEach((child) => collectText(child, out));
}

function allText(doc: unknown): string {
  const parts: string[] = [];
  collectText(doc, parts);
  return parts.join('');
}

/** Zeichen aller Textknoten (ohne Formatierung/Trenner); von Editor und Server gemeinsam genutzt. */
export function countBulletinChars(doc: unknown): number {
  return [...allText(doc)].length;
}

export function isBulletinEmpty(doc: unknown): boolean {
  return allText(doc).trim() === '';
}
```

Run: `npx vitest run src/lib/dashboard/bulletin-doc.test.ts` → PASS.

- [ ] **Step 5: Failing Test `bulletin-render.test.ts`** (kein JSX, `.test.ts`)

```ts
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { renderBulletinDoc } from './bulletin-render';

const html = (doc: unknown, classNames = {}) => renderToStaticMarkup(createElement(Fragment, null, ...renderBulletinDoc(doc, classNames)));
const text = (value: string, marks?: { type: string }[]) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });

describe('renderBulletinDoc', () => {
  it('rendert Überschrift, Absatz, Fett/Kursiv und Aufzählung', () => {
    const out = html({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 3 }, content: [text('Titel')] },
        { type: 'paragraph', content: [text('a '), text('b', [{ type: 'bold' }]), text('c', [{ type: 'italic' }])] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('Punkt')] }] }] },
      ],
    });
    expect(out).toBe('<h3>Titel</h3><p>a <strong>b</strong><em>c</em></p><ul><li>Punkt</li></ul>');
  });

  it('übernimmt Klassen aus classNames', () => {
    const out = html({ type: 'doc', content: [{ type: 'paragraph', content: [text('x')] }] }, { p: 'abc' });
    expect(out).toBe('<p class="abc">x</p>');
  });

  it('überspringt leere Absätze', () => {
    const out = html({ type: 'doc', content: [{ type: 'paragraph' }, { type: 'paragraph', content: [text('x')] }] });
    expect(out).toBe('<p>x</p>');
  });

  it('gibt nie Script, Bild oder Link aus - Text wird escaped', () => {
    const out = html({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [text('<script>alert(1)</script>', [{ type: 'link', attrs: { href: 'javascript:x' } }])] },
        { type: 'image', attrs: { src: 'x' } },
        { type: 'script', content: [text('boom')] },
      ],
    });
    expect(out).toBe('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<a ');
    expect(out).not.toContain('style=');
  });

  it('liefert für kein doc nichts', () => {
    expect(renderBulletinDoc(null)).toEqual([]);
    expect(renderBulletinDoc({ type: 'paragraph' })).toEqual([]);
  });
});
```

- [ ] **Step 6: Test laufen lassen (FAIL), dann `bulletin-render.tsx` schreiben**

Run: `npx vitest run src/lib/dashboard/bulletin-render.test.ts` → FAIL. Dann:

```tsx
import { Fragment, type ReactNode } from 'react';

export interface BulletinClassNames {
  h3?: string;
  p?: string;
  ul?: string;
  li?: string;
  strong?: string;
  em?: string;
}

interface LooseNode {
  type?: unknown;
  text?: unknown;
  content?: unknown;
  marks?: unknown;
}

function asNode(value: unknown): LooseNode | null {
  return value !== null && typeof value === 'object' ? (value as LooseNode) : null;
}

function childNodes(node: LooseNode): LooseNode[] {
  if (!Array.isArray(node.content)) return [];
  return node.content.map(asNode).filter((child): child is LooseNode => child !== null);
}

function hasText(node: LooseNode): boolean {
  return childNodes(node).some((child) => child.type === 'text' && typeof child.text === 'string' && child.text !== '');
}

function renderInline(node: LooseNode, key: number, cls: BulletinClassNames): ReactNode {
  if (node.type !== 'text' || typeof node.text !== 'string') return null;
  let out: ReactNode = node.text;
  const marks = Array.isArray(node.marks) ? node.marks : [];
  for (const mark of marks) {
    const type = asNode(mark)?.type;
    if (type === 'bold') out = <strong className={cls.strong}>{out}</strong>;
    else if (type === 'italic') out = <em className={cls.em}>{out}</em>;
    // Jede andere Mark wird bewusst verworfen (nur der Text bleibt).
  }
  return <Fragment key={key}>{out}</Fragment>;
}

function renderInlineChildren(node: LooseNode, cls: BulletinClassNames): ReactNode[] {
  return childNodes(node).map((child, index) => renderInline(child, index, cls));
}

function renderList(node: LooseNode, key: number, cls: BulletinClassNames): ReactNode {
  return (
    <ul key={key} className={cls.ul}>
      {childNodes(node)
        .filter((item) => item.type === 'listItem')
        .map((item, index) => (
          <li key={index} className={cls.li}>
            {childNodes(item).map((child, childIndex) => {
              if (child.type === 'paragraph') return <Fragment key={childIndex}>{renderInlineChildren(child, cls)}</Fragment>;
              if (child.type === 'bulletList') return renderList(child, childIndex, cls);
              return null;
            })}
          </li>
        ))}
    </ul>
  );
}

function renderBlock(node: LooseNode, key: number, cls: BulletinClassNames): ReactNode {
  switch (node.type) {
    case 'heading':
      return hasText(node) ? (
        <h3 key={key} className={cls.h3}>
          {renderInlineChildren(node, cls)}
        </h3>
      ) : null;
    case 'paragraph':
      return hasText(node) ? (
        <p key={key} className={cls.p}>
          {renderInlineChildren(node, cls)}
        </p>
      ) : null;
    case 'bulletList':
      return renderList(node, key, cls);
    default:
      // Unbekannte Knoten (Bild, Script, ...) werden ignoriert, nie als HTML ausgegeben.
      return null;
  }
}

/**
 * Übersetzt ein (bereits per bulletin-doc.ts validiertes) Brett-Dokument in React-Elemente. Es gibt keinen
 * HTML-String und kein dangerouslySetInnerHTML: nur die Allowlist unten wird zu Elementen, alles andere fällt weg.
 */
export function renderBulletinDoc(doc: unknown, classNames: BulletinClassNames = {}): ReactNode[] {
  const root = asNode(doc);
  if (!root || root.type !== 'doc') return [];
  return childNodes(root).map((node, index) => renderBlock(node, index, classNames));
}
```

Run: `npx vitest run src/lib/dashboard/bulletin-render.test.ts` → PASS.

- [ ] **Step 7: Paste-Normalisierung (Test, dann Code)**

`bulletin-paste.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { normalizePastedHtml } from './bulletin-paste';

describe('normalizePastedHtml', () => {
  it('macht aus jeder Überschriftenebene eine h3 ohne Attribute', () => {
    expect(normalizePastedHtml('<h1 class="x" style="color:red">Titel</h1><h5>Neben</h5>')).toBe('<h3>Titel</h3><h3>Neben</h3>');
  });

  it('entfernt script- und style-Blöcke samt Inhalt', () => {
    expect(normalizePastedHtml('<style>p{color:red}</style><p>a</p><script>alert(1)</script>')).toBe('<p>a</p>');
  });

  it('lässt normalen Text unverändert', () => {
    expect(normalizePastedHtml('<p>Hallo <strong>Welt</strong></p>')).toBe('<p>Hallo <strong>Welt</strong></p>');
  });
});
```

`bulletin-paste.ts`:

```ts
/**
 * Vorbereitung für eingefügtes HTML (Word/Web): Überschriften werden zu h3, script/style fallen weg. Alles
 * Weitere (Links, Bilder, Tabellen, Farben) verwirft der Tiptap-Schema-Parser ohnehin, weil die Erweiterungen
 * dafür im Editor abgeschaltet sind.
 */
export function normalizePastedHtml(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<h[1-6]\b[^>]*>/gi, '<h3>')
    .replace(/<\/h[1-6]>/gi, '</h3>');
}
```

- [ ] **Step 8: Alles zusammen**

Run: `npx vitest run src/lib/dashboard` → alle Unit-Tests PASS (die `.db.test.ts` laufen hier nicht mit).
Run: `npx tsc --noEmit` → keine Fehler.

---

### Task 3: Speichern/Lesen (module-store) und Server Actions

**Files:**
- Create: `src/lib/dashboard/module-store.ts`, `src/lib/dashboard/module-store.db.test.ts`
- Modify: `src/app/(app)/admin/heimatfeuerwehr/actions.ts` (zwei neue Actions am Dateiende anhängen)

**Interfaces:**
- Consumes: `canManageHeimatfeuerwehrFor`, `assertPermission`, `ForbiddenError`, `prisma`, `Prisma` (`@prisma/client`), Task 2 (`parseBulletinDoc`, `countBulletinChars`, `isBulletinEmpty`, `BULLETIN_MAX_CHARS`, `allowedDutyMonths`, `isAllowedDutyMonth`, `monthLabel`, `DUTY_MONTH_PATTERN`, `currentMonthVienna`), Prisma-Felder aus Task 1.
- Produces: `saveBulletinBoardAs`, `saveMonthlyDutyAs`, `getMonthlyDutiesForAdmin`, `getCurrentMonthlyDuty`, `SaveResult`, `MonthlyDutyValues`; Server Actions `saveBulletinBoard(organizationId: string, doc: unknown): Promise<{ error?: string }>` und `saveMonthlyDuty(organizationId: string, month: string, vehicleCleaning: string, socialEvening: string): Promise<{ error?: string }>`.

- [ ] **Step 1: Failing DB-Test `module-store.db.test.ts`**

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db/prisma';
import type { SessionUser } from '@/types/next-auth';
import {
  getCurrentMonthlyDuty,
  getMonthlyDutiesForAdmin,
  saveBulletinBoardAs,
  saveMonthlyDutyAs,
} from './module-store';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `dash-mod-${Date.now()}`;
const NOW = new Date('2026-12-08T10:00:00Z');
let orgId = '';
let otherOrgId = '';

function actor(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'actor',
    email: 'a@example.local',
    name: 'Florian Krebs',
    homeOrganizationId: orgId,
    homeOrganizationType: 'FEUERWEHR',
    secondaryOrganizationId: null,
    homeAbschnittOrganizationId: orgId,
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

const text = (value: string) => ({ type: 'text', text: value });
const docOf = (value: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [text(value)] }] });

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { name: `${RUN}-org`, nummer: `${RUN}-org`, type: 'FEUERWEHR' } })).id;
  otherOrgId = (await prisma.organization.create({ data: { name: `${RUN}-other`, nummer: `${RUN}-other`, type: 'FEUERWEHR' } })).id;
});

afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } }); // MonthlyDuty: onDelete Cascade
});

describe('saveBulletinBoardAs', () => {
  const admin = () => actor({ feuerwehrAdminOrgIds: [orgId] });

  it('speichert ein gültiges Dokument mit Zeitpunkt und Namen', async () => {
    expect(await saveBulletinBoardAs(admin(), orgId, docOf('Hallo Welt'))).toEqual({});
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.bulletinBoard).toEqual(docOf('Hallo Welt'));
    expect(org.bulletinUpdatedByName).toBe('Florian Krebs');
    expect(org.bulletinUpdatedAt).not.toBeNull();
  });

  it('lehnt mehr als 600 Zeichen ab und lässt den bisherigen Text stehen', async () => {
    const result = await saveBulletinBoardAs(admin(), orgId, docOf('x'.repeat(601)));
    expect(result.error).toMatch(/600/);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    expect(org.bulletinBoard).toEqual(docOf('Hallo Welt'));
  });

  it('genau 600 Zeichen sind erlaubt', async () => {
    expect(await saveBulletinBoardAs(admin(), orgId, docOf('y'.repeat(600)))).toEqual({});
  });

  it('lehnt unerlaubte Knoten ab', async () => {
    const bad = { type: 'doc', content: [{ type: 'image', attrs: { src: 'x' } }] };
    expect((await saveBulletinBoardAs(admin(), orgId, bad)).error).toBeTruthy();
  });

  it('ein Dokument ohne Text und null leeren das Brett', async () => {
    await saveBulletinBoardAs(admin(), orgId, docOf('nochmal'));
    expect(await saveBulletinBoardAs(admin(), orgId, { type: 'doc', content: [{ type: 'paragraph' }] })).toEqual({});
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: orgId } })).bulletinBoard).toBeNull();
    await saveBulletinBoardAs(admin(), orgId, docOf('nochmal'));
    expect(await saveBulletinBoardAs(admin(), orgId, null)).toEqual({});
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: orgId } })).bulletinBoard).toBeNull();
  });

  it('ohne Recht für diese Feuerwehr: ForbiddenError', async () => {
    const stranger = actor({ feuerwehrAdminOrgIds: [otherOrgId] });
    await expect(saveBulletinBoardAs(stranger, orgId, docOf('x'))).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('saveMonthlyDutyAs / Lesen', () => {
  const admin = () => actor({ feuerwehrAdminOrgIds: [orgId] });
  const input = (over: Record<string, string> = {}) => ({
    organizationId: orgId,
    month: '2026-12',
    vehicleCleaning: 'Gruppe 2 · Thomas Wagner',
    socialEvening: '  Fr 18.12. · Andrea Gruber  ',
    ...over,
  });

  it('legt an, trimmt, und aktualisiert danach dieselbe Zeile (Upsert)', async () => {
    expect(await saveMonthlyDutyAs(admin(), input(), NOW)).toEqual({});
    expect(await saveMonthlyDutyAs(admin(), input({ vehicleCleaning: 'Gruppe 3' }), NOW)).toEqual({});
    const rows = await prisma.monthlyDuty.findMany({ where: { organizationId: orgId, month: '2026-12' } });
    expect(rows).toHaveLength(1);
    expect(rows[0].vehicleCleaning).toBe('Gruppe 3');
    expect(rows[0].socialEvening).toBe('Fr 18.12. · Andrea Gruber');
  });

  it('leere Felder werden zu null', async () => {
    await saveMonthlyDutyAs(admin(), input({ vehicleCleaning: '   ', socialEvening: '' }), NOW);
    const row = await prisma.monthlyDuty.findUniqueOrThrow({ where: { organizationId_month: { organizationId: orgId, month: '2026-12' } } });
    expect(row.vehicleCleaning).toBeNull();
    expect(row.socialEvening).toBeNull();
  });

  it('lehnt Monate außerhalb des Fensters ab', async () => {
    expect((await saveMonthlyDutyAs(admin(), input({ month: '2026-11' }), NOW)).error).toBeTruthy();
    expect((await saveMonthlyDutyAs(admin(), input({ month: '2027-03' }), NOW)).error).toBeTruthy();
    expect((await saveMonthlyDutyAs(admin(), input({ month: 'abc' }), NOW)).error).toBeTruthy();
    expect(await prisma.monthlyDuty.count({ where: { organizationId: orgId, month: { in: ['2026-11', '2027-03'] } } })).toBe(0);
  });

  it('lehnt mehr als 80 Zeichen je Feld ab, genau 80 sind erlaubt', async () => {
    expect((await saveMonthlyDutyAs(admin(), input({ vehicleCleaning: 'a'.repeat(81) }), NOW)).error).toMatch(/80/);
    expect(await saveMonthlyDutyAs(admin(), input({ vehicleCleaning: 'a'.repeat(80) }), NOW)).toEqual({});
  });

  it('ohne Recht für diese Feuerwehr: ForbiddenError', async () => {
    const stranger = actor({ feuerwehrAdminOrgIds: [otherOrgId] });
    await expect(saveMonthlyDutyAs(stranger, input(), NOW)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('getMonthlyDutiesForAdmin liefert die drei Monate mit Beschriftung, leere Werte als Leerstring', async () => {
    await saveMonthlyDutyAs(admin(), input({ vehicleCleaning: 'Gruppe 1', socialEvening: '' }), NOW);
    const months = await getMonthlyDutiesForAdmin(orgId, NOW);
    expect(months.map((m) => m.month)).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(months.map((m) => m.label)).toEqual(['Dezember 2026', 'Jänner 2027', 'Februar 2027']);
    expect(months[0].values).toEqual({ vehicleCleaning: 'Gruppe 1', socialEvening: '' });
    expect(months[1].values).toEqual({ vehicleCleaning: '', socialEvening: '' });
  });

  it('getCurrentMonthlyDuty liest nur den aktuellen Wiener Monat', async () => {
    await saveMonthlyDutyAs(admin(), input({ month: '2027-01', vehicleCleaning: 'Januar' }), NOW);
    expect((await getCurrentMonthlyDuty(orgId, NOW))?.vehicleCleaning).toBe('Gruppe 1');
    expect((await getCurrentMonthlyDuty(orgId, new Date('2027-01-10T10:00:00Z')))?.vehicleCleaning).toBe('Januar');
    expect(await getCurrentMonthlyDuty(orgId, new Date('2027-02-10T10:00:00Z'))).toBeNull();
  });
});
```

- [ ] **Step 2: Test laufen lassen (FAIL), dann `module-store.ts` schreiben**

Run: `npx vitest run --config vitest.db.config.ts src/lib/dashboard/module-store.db.test.ts` → FAIL (Modul fehlt). Dann:

```ts
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { assertPermission, canManageHeimatfeuerwehrFor } from '@/lib/auth/permissions';
import type { SessionUser } from '@/types/next-auth';
import { BULLETIN_MAX_CHARS, countBulletinChars, isBulletinEmpty, parseBulletinDoc } from './bulletin-doc';
import { allowedDutyMonths, currentMonthVienna, DUTY_MONTH_PATTERN, isAllowedDutyMonth, monthLabel } from './duty-months';

export interface SaveResult {
  error?: string;
}

export interface MonthlyDutyValues {
  vehicleCleaning: string;
  socialEvening: string;
}

const DUTY_FIELD_MAX = 80;

/**
 * Speichert das Schwarze Brett (input = null leert es). Fehlendes Recht: ForbiddenError; fachliche Fehler als
 * `{ error }`. Ein Dokument ohne Text wird wie "leer" als null gespeichert. Der Schalter selbst bleibt unberührt.
 */
export async function saveBulletinBoardAs(user: SessionUser, organizationId: string, input: unknown): Promise<SaveResult> {
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  let board: Prisma.InputJsonValue | typeof Prisma.DbNull = Prisma.DbNull;
  if (input !== null) {
    const parsed = parseBulletinDoc(input);
    if (!parsed.ok) return { error: parsed.error };
    if (countBulletinChars(parsed.doc) > BULLETIN_MAX_CHARS) {
      return { error: `Das Schwarze Brett darf höchstens ${BULLETIN_MAX_CHARS} Zeichen enthalten.` };
    }
    if (!isBulletinEmpty(parsed.doc)) board = parsed.doc as Prisma.InputJsonValue;
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { bulletinBoard: board, bulletinUpdatedAt: new Date(), bulletinUpdatedByName: user.name },
  });
  return {};
}

function normalizeDutyField(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Speichert die Diensteinteilung eines Monats (Upsert); nur aktueller Monat und die zwei folgenden. */
export async function saveMonthlyDutyAs(
  user: SessionUser,
  input: { organizationId: string; month: string; vehicleCleaning: string; socialEvening: string },
  now: Date = new Date(),
): Promise<SaveResult> {
  assertPermission(canManageHeimatfeuerwehrFor(user, input.organizationId));

  if (!DUTY_MONTH_PATTERN.test(input.month) || !isAllowedDutyMonth(input.month, now)) {
    return { error: 'Dieser Monat kann nicht bearbeitet werden.' };
  }
  const vehicleCleaning = normalizeDutyField(input.vehicleCleaning);
  const socialEvening = normalizeDutyField(input.socialEvening);
  if ((vehicleCleaning?.length ?? 0) > DUTY_FIELD_MAX || (socialEvening?.length ?? 0) > DUTY_FIELD_MAX) {
    return { error: `Höchstens ${DUTY_FIELD_MAX} Zeichen pro Feld.` };
  }

  await prisma.monthlyDuty.upsert({
    where: { organizationId_month: { organizationId: input.organizationId, month: input.month } },
    create: { organizationId: input.organizationId, month: input.month, vehicleCleaning, socialEvening },
    update: { vehicleCleaning, socialEvening },
  });
  return {};
}

/** Die drei bearbeitbaren Monate mit Beschriftung und Werten (leer = ''), für die Verwaltung. */
export async function getMonthlyDutiesForAdmin(
  organizationId: string,
  now: Date = new Date(),
): Promise<{ month: string; label: string; values: MonthlyDutyValues }[]> {
  const months = allowedDutyMonths(now);
  const rows = await prisma.monthlyDuty.findMany({ where: { organizationId, month: { in: months } } });
  return months.map((month) => {
    const row = rows.find((candidate) => candidate.month === month);
    return {
      month,
      label: monthLabel(month),
      values: { vehicleCleaning: row?.vehicleCleaning ?? '', socialEvening: row?.socialEvening ?? '' },
    };
  });
}

/** Eintrag des aktuellen Wiener Kalendermonats für das Dashboard (null = keiner angelegt). */
export async function getCurrentMonthlyDuty(
  organizationId: string,
  now: Date = new Date(),
): Promise<{ vehicleCleaning: string | null; socialEvening: string | null } | null> {
  const row = await prisma.monthlyDuty.findUnique({
    where: { organizationId_month: { organizationId, month: currentMonthVienna(now) } },
    select: { vehicleCleaning: true, socialEvening: true },
  });
  return row;
}
```

Run: `npx vitest run --config vitest.db.config.ts src/lib/dashboard/module-store.db.test.ts` → alle PASS.

- [ ] **Step 3: Server Actions anhängen**

Am Ende von `actions.ts` (`requireUser`, `revalidatePath` sind bereits importiert) anhängen und oben die Imports `import { saveBulletinBoardAs, saveMonthlyDutyAs } from '@/lib/dashboard/module-store';` ergänzen:

```ts
export interface DashboardModuleState {
  error?: string;
}

/** Schwarzes Brett speichern (doc = null leert es). Recht und Inhalt werden hier serverseitig neu geprüft. */
export async function saveBulletinBoard(organizationId: string, doc: unknown): Promise<DashboardModuleState> {
  const user = await requireUser();
  const result = await saveBulletinBoardAs(user, organizationId, doc);
  if (result.error) return { error: result.error };
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export async function saveMonthlyDuty(
  organizationId: string,
  month: string,
  vehicleCleaning: string,
  socialEvening: string,
): Promise<DashboardModuleState> {
  const user = await requireUser();
  const result = await saveMonthlyDutyAs(user, { organizationId, month, vehicleCleaning, socialEvening });
  if (result.error) return { error: result.error };
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}
```

- [ ] **Step 4: Typen**

Run: `npx tsc --noEmit` → keine Fehler.

---

### Task 4: Verwaltung – Diensteinteilung (Monats-Chips und Felder)

**Files:**
- Create: `src/app/(app)/admin/heimatfeuerwehr/monthly-duties-form.tsx`
- Modify: `src/app/(app)/admin/heimatfeuerwehr/page.tsx`

**Interfaces:**
- Consumes: `saveMonthlyDuty` (Task 3), `getMonthlyDutiesForAdmin` (Task 3), `FunktionenCard`-Prop `dutiesSlot` (Task 1), `Input`/`Button` (`@/components/ui/input`, `@/components/ui/button`), `toast` (`sonner`).
- Produces: Komponente `MonthlyDutiesForm({ organizationId, months })` mit `months: { month: string; label: string; values: { vehicleCleaning: string; socialEvening: string } }[]`.

- [ ] **Step 1: Komponente schreiben**

`monthly-duties-form.tsx`:

```tsx
'use client';

import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { saveMonthlyDuty } from './actions';

interface DutyValues {
  vehicleCleaning: string;
  socialEvening: string;
}

interface MonthlyDutiesFormProps {
  organizationId: string;
  months: { month: string; label: string; values: DutyValues }[];
}

const FIELD_MAX = 80;

/** Diensteinteilung: Monats-Chips (aktueller + zwei Folgemonate), je Monat zwei Freitextfelder, Speichern je Monat. */
export function MonthlyDutiesForm({ organizationId, months }: MonthlyDutiesFormProps) {
  const [activeMonth, setActiveMonth] = useState(months[0].month);
  const [saved, setSaved] = useState<Record<string, DutyValues>>(() => Object.fromEntries(months.map((m) => [m.month, m.values])));
  const [drafts, setDrafts] = useState<Record<string, DutyValues>>(() => Object.fromEntries(months.map((m) => [m.month, m.values])));
  const [pending, startTransition] = useTransition();

  const draft = drafts[activeMonth];
  const isDirty = (month: string) =>
    drafts[month].vehicleCleaning !== saved[month].vehicleCleaning || drafts[month].socialEvening !== saved[month].socialEvening;

  function selectMonth(month: string) {
    if (month === activeMonth) return;
    if (isDirty(activeMonth) && !window.confirm('Ungespeicherte Änderungen in diesem Monat verwerfen?')) return;
    // Beim Wechsel wird der verlassene Monat auf den gespeicherten Stand zurückgesetzt.
    setDrafts((current) => ({ ...current, [activeMonth]: saved[activeMonth] }));
    setActiveMonth(month);
  }

  function update(field: keyof DutyValues, value: string) {
    setDrafts((current) => ({ ...current, [activeMonth]: { ...current[activeMonth], [field]: value } }));
  }

  function save() {
    const month = activeMonth;
    const values = drafts[month];
    startTransition(async () => {
      try {
        const result = await saveMonthlyDuty(organizationId, month, values.vehicleCleaning, values.socialEvening);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        setSaved((current) => ({ ...current, [month]: values }));
        toast.success('Diensteinteilung gespeichert.');
      } catch {
        toast.error('Änderung konnte nicht gespeichert werden.');
      }
    });
  }

  return (
    <div className="rounded-lg bg-surface-sunken p-4">
      <div role="group" aria-label="Monat" className="mb-4 flex flex-wrap gap-2">
        {months.map((m) => {
          const active = m.month === activeMonth;
          return (
            <button
              key={m.month}
              type="button"
              aria-pressed={active}
              onClick={() => selectMonth(m.month)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${
                active ? 'bg-ink text-white' : 'bg-surface text-ink shadow-card hover:bg-white'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Verantwortlich Fahrzeugreinigung
          <Input
            value={draft.vehicleCleaning}
            maxLength={FIELD_MAX}
            onChange={(event) => update('vehicleCleaning', event.target.value)}
            placeholder="z. B. Gruppe 2 · Thomas Wagner, Julia Reiter"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Verantwortlich Kameradschaftsabend
          <Input
            value={draft.socialEvening}
            maxLength={FIELD_MAX}
            onChange={(event) => update('socialEvening', event.target.value)}
            placeholder="z. B. Fr 21.08. · Andrea Gruber, Florian Krebs"
          />
        </label>
      </div>

      <p className="mt-3 text-xs text-ink-faint">
        Ein leeres Feld wird auf dem Dashboard nicht angezeigt. Folgemonate lassen sich vorab befüllen. Wird öffentlich im
        Feuerwehrhaus angezeigt, keine Telefonnummern oder Gesundheitsdaten eintragen.
      </p>

      <div className="mt-4 flex justify-end">
        <Button type="button" onClick={save} disabled={pending || !isDirty(activeMonth)}>
          {pending ? 'Speichern…' : 'Speichern'}
        </Button>
      </div>
    </div>
  );
}
```

Prüfen: die Tokens `bg-surface-sunken`, `bg-surface`, `shadow-card`, `text-ink`, `text-ink-faint` existieren bereits (werden in `feature-toggle-row.tsx`/`funktionen-card.tsx` genutzt); `Button` hat die Standard-Variante für die Hauptaktion (andernfalls in `src/components/ui/button.tsx` nachsehen und die vorhandene Hauptvariante nutzen).

- [ ] **Step 2: In die Seite einhängen**

In `page.tsx`: oben `import { MonthlyDutiesForm } from './monthly-duties-form';` und `import { getMonthlyDutiesForAdmin } from '@/lib/dashboard/module-store';`. Direkt nach `const notificationFormSettings = await getNotificationFormSettings(selectedOrgId);` ergänzen:

```ts
  const monthlyDuties = selectedOrgFull.featureMonthlyDuties ? await getMonthlyDutiesForAdmin(selectedOrgId) : [];
```

Im `<FunktionenCard …/>` die Prop ergänzen:

```tsx
        dutiesSlot={
          selectedOrgFull.featureMonthlyDuties ? (
            <MonthlyDutiesForm key={selectedOrgId} organizationId={selectedOrgId} months={monthlyDuties} />
          ) : undefined
        }
```

- [ ] **Step 3: Typen und Build-Check**

Run: `npx tsc --noEmit` → keine Fehler. (Die Bedienung ist lokal nicht klickbar: React hydratisiert im Browser-Werkzeug nicht; Prüfung später auf DEV.)

---

### Task 5: Verwaltung – Schwarzes Brett (Tiptap-Editor)

**Files:**
- Modify: `package.json`, `package-lock.json` (Abhängigkeiten)
- Create: `src/app/(app)/admin/heimatfeuerwehr/bulletin-board-editor.tsx`
- Modify: `src/app/globals.css` (Editor-Styles)
- Modify: `src/app/(app)/admin/heimatfeuerwehr/page.tsx`

**Interfaces:**
- Consumes: `saveBulletinBoard` (Task 3), `normalizePastedHtml`, `countBulletinChars`, `isBulletinEmpty`, `BULLETIN_MAX_CHARS` (Task 2), `FunktionenCard`-Prop `bulletinSlot` (Task 1).
- Produces: Komponente `BulletinBoardEditor({ organizationId, initialDoc, updatedLabel })` mit `initialDoc: unknown | null`, `updatedLabel: string | null` (fertig formatiert, z. B. "Zuletzt geändert 03.08.2026 durch Florian Krebs").

- [ ] **Step 1: Abhängigkeiten installieren**

Run: `npm install @tiptap/react@^3.35.2 @tiptap/pm@^3.35.2 @tiptap/starter-kit@^3.35.2`
Expected: drei neue `dependencies` in `package.json`; sonst keine Änderungen an anderen Paketen (Diff von `package.json` prüfen: nur diese drei Zeilen). Die exakten Optionsnamen des installierten `@tiptap/react` und `@tiptap/starter-kit` gegen deren Typdefinitionen in `node_modules` prüfen (`useEditor`-Optionen `immediatelyRender`, `shouldRerenderOnTransaction`, `editorProps`; StarterKit-Optionen); weicht ein Name ab, den Namen anpassen, das Verhalten (siehe Schritt 2) bleibt.

- [ ] **Step 2: Editor schreiben**

`bulletin-board-editor.tsx`:

```tsx
'use client';

import { useEffect, useState, useTransition } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { BULLETIN_MAX_CHARS, countBulletinChars, isBulletinEmpty } from '@/lib/dashboard/bulletin-doc';
import { normalizePastedHtml } from '@/lib/dashboard/bulletin-paste';
import { saveBulletinBoard } from './actions';

interface BulletinBoardEditorProps {
  organizationId: string;
  initialDoc: unknown | null;
  updatedLabel: string | null;
}

function ToolbarButton({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={`flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-semibold ${
        active ? 'bg-ink text-white' : 'bg-surface text-ink shadow-card hover:bg-white'
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Editor für das Schwarze Brett. Erlaubt sind nur Fett, Kursiv, Überschrift (h3), Aufzählung und Absatz - alles
 * andere ist abgeschaltet, passend zum serverseitigen Schema (lib/dashboard/bulletin-doc.ts). Gespeichert wird nur
 * per Button (kein Autosave: die Anzeige ist öffentlich und soll keine halbfertigen Sätze zeigen).
 */
export function BulletinBoardEditor({ organizationId, initialDoc, updatedLabel }: BulletinBoardEditorProps) {
  const [baseline, setBaseline] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const editor = useEditor({
    immediatelyRender: false,
    // Der Zähler und die aktiven Toolbar-Zustände werden bei jeder Änderung neu gelesen.
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        hardBreak: false,
        horizontalRule: false,
        link: false,
        orderedList: false,
        strike: false,
        underline: false,
      }),
    ],
    content: initialDoc ?? undefined,
    editorProps: {
      attributes: { class: 'bulletin-editor', 'aria-label': 'Text des Schwarzen Bretts', role: 'textbox', 'aria-multiline': 'true' },
      transformPastedHTML: normalizePastedHtml,
    },
    onCreate: ({ editor: created }) => setBaseline(JSON.stringify(created.getJSON())),
  });

  const json = editor ? editor.getJSON() : null;
  const chars = json ? countBulletinChars(json) : 0;
  const overLimit = chars > BULLETIN_MAX_CHARS;
  const dirty = json !== null && baseline !== null && JSON.stringify(json) !== baseline;

  // Beim Verlassen/Neuladen des Tabs mit ungespeicherten Änderungen nachfragen (Navigation innerhalb der App
  // wird dadurch nicht abgefangen - sie verwirft ungespeicherte Änderungen).
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  function persist(doc: unknown | null, successMessage: string) {
    startTransition(async () => {
      try {
        const result = await saveBulletinBoard(organizationId, doc);
        if (result.error) {
          toast.error(result.error);
          return;
        }
        if (editor) setBaseline(JSON.stringify(editor.getJSON()));
        toast.success(successMessage);
      } catch {
        toast.error('Änderung konnte nicht gespeichert werden.');
      }
    });
  }

  function save() {
    if (!editor || overLimit) return;
    // Ein Dokument ohne Text wird als "Brett leeren" gespeichert.
    persist(isBulletinEmpty(editor.getJSON()) ? null : editor.getJSON(), 'Schwarzes Brett gespeichert.');
  }

  function clear() {
    if (!editor) return;
    if (!window.confirm('Das Schwarze Brett wirklich leeren? Der Text wird gelöscht.')) return;
    editor.commands.clearContent();
    persist(null, 'Schwarzes Brett geleert.');
  }

  return (
    <div className="rounded-lg bg-surface-sunken p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ToolbarButton label="Fett" active={editor?.isActive('bold') ?? false} onClick={() => editor?.chain().focus().toggleBold().run()}>
          B
        </ToolbarButton>
        <ToolbarButton label="Kursiv" active={editor?.isActive('italic') ?? false} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <span className="italic">I</span>
        </ToolbarButton>
        <ToolbarButton
          label="Überschrift"
          active={editor?.isActive('heading', { level: 3 }) ?? false}
          onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H
        </ToolbarButton>
        <ToolbarButton label="Aufzählung" active={editor?.isActive('bulletList') ?? false} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          •≡
        </ToolbarButton>
        <span className="ml-1 text-xs text-ink-faint">Nur Fett, Kursiv, Überschrift und Aufzählung.</span>
        <span className={`ml-auto text-xs font-medium ${overLimit ? 'text-danger' : 'text-ink-faint'}`} aria-live="polite">
          {chars} / {BULLETIN_MAX_CHARS}
        </span>
      </div>

      <div className="rounded-lg border border-line bg-white focus-within:ring-2 focus-within:ring-ring">
        <EditorContent editor={editor} />
      </div>

      <p className="mt-2 text-xs text-ink-faint">
        Wird öffentlich im Feuerwehrhaus angezeigt, keine Telefonnummern oder Gesundheitsdaten eintragen.
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-faint">
          {updatedLabel ? `${updatedLabel} · ` : ''}Was nicht ins Feld passt, wird auf dem Dashboard abgeschnitten.
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={clear} disabled={pending || !editor}>
            Leeren
          </Button>
          <Button type="button" onClick={save} disabled={pending || !editor || overLimit || !dirty}>
            {pending ? 'Speichern…' : 'Speichern'}
          </Button>
        </div>
      </div>
    </div>
  );
}
```

Hinweise: `variant="outline"` und `text-danger`/`ring-ring` prüfen (existieren in `components/ui/button.tsx` bzw. `tailwind.config.ts`, siehe `src/app/(app)/admin/CLAUDE.md`); sonst die vorhandenen Varianten/Tokens verwenden. Der Initialwert `content: initialDoc ?? undefined` wird von Tiptap nur übernommen, wenn er zum Schema passt (er wurde serverseitig mit demselben Schema validiert).

- [ ] **Step 3: Editor-Styles**

An `src/app/globals.css` anhängen (Tailwind-Preflight setzt Listen und Überschriften zurück):

```css
/* Schwarzes Brett (Verwaltung): Inhaltsstile im Tiptap-Editor. */
.bulletin-editor {
  min-height: 140px;
  padding: 12px 14px;
  outline: none;
  font-size: 15px;
  line-height: 1.45;
}
.bulletin-editor h3 {
  font-size: 18px;
  font-weight: 700;
  margin: 0 0 6px;
}
.bulletin-editor p {
  margin: 0 0 6px;
}
.bulletin-editor ul {
  list-style: disc;
  padding-left: 22px;
  margin: 0 0 6px;
}
```

- [ ] **Step 4: In die Seite einhängen**

In `page.tsx` `import { BulletinBoardEditor } from './bulletin-board-editor';` ergänzen. Im `selectedOrgFull`-`select` `bulletinBoard: true, bulletinUpdatedAt: true, bulletinUpdatedByName: true,` ergänzen. Vor dem `return (` ergänzen:

```ts
  const bulletinUpdatedLabel =
    selectedOrgFull.bulletinUpdatedAt && selectedOrgFull.bulletinUpdatedByName
      ? `Zuletzt geändert ${selectedOrgFull.bulletinUpdatedAt.toLocaleDateString('de-AT')} durch ${selectedOrgFull.bulletinUpdatedByName}`
      : null;
```

Im `<FunktionenCard …/>`:

```tsx
        bulletinSlot={
          selectedOrgFull.featureBulletinBoard ? (
            <BulletinBoardEditor
              key={selectedOrgId}
              organizationId={selectedOrgId}
              initialDoc={selectedOrgFull.bulletinBoard}
              updatedLabel={bulletinUpdatedLabel}
            />
          ) : undefined
        }
```

(`selectedOrgFull.bulletinBoard` ist `JsonValue | null`; der Prop-Typ `unknown | null` nimmt ihn an.)

- [ ] **Step 5: Typen**

Run: `npx tsc --noEmit` → keine Fehler. Run: `npx vitest run src/lib/dashboard` → weiterhin PASS.

---

### Task 6: Dashboard – kompakte Termin-Zeile

**Files:**
- Modify: `src/app/globals.css`
- Modify: `src/components/dashboard/height-fitted-list.tsx`
- Create: `src/components/dashboard/event-row.tsx`
- Modify: `src/app/dashboard/[token]/page.tsx` (Spalte 1, Zeilen ca. 136-184; Hilfsfunktion `formatEventTime` und Konstante `WEEKDAY_SHORT` wandern in `event-row.tsx`)

**Interfaces:**
- Consumes: `MONTH_SHORT` (`@/lib/format`), bestehende `HeightFittedList`.
- Produces: `DashboardEventRow({ event, color })` mit `event: { id: string; title: string; location: string | null; startsAt: Date; endsAt: Date; allDay: boolean }`, `color: string`; `HeightFittedList` bekommt `gap?: string` (Standard `'11px'`).

- [ ] **Step 1: Schriftklassen**

In `globals.css` die Klasse `.dash-event-title` ersetzen und zwei neue Klassen anfügen (alle drei direkt bei den anderen `.dash-*`):

```css
.dash-event-title {
  font-size: clamp(18px, 1.1vw, 28px);
}
.dash-event-sub {
  font-size: clamp(14px, 0.85vw, 21px);
}
.dash-event-time {
  font-size: clamp(18px, 1.15vw, 29px);
}
```

(`.dash-event-title` wird nur von den Termin-Zeilen genutzt; mit `grep -rn "dash-event-title" src` bestätigen.)

- [ ] **Step 2: `HeightFittedList` mit Gap-Prop**

In `height-fitted-list.tsx`: Props-Interface um `/** Abstand zwischen den Einträgen (CSS-Länge); der Messalgorithmus liest ihn aus dem Computed Style. */ gap?: string;` erweitern, Signatur `{ minVisible, maxVisible, gap = '11px', children }`, und das Wurzel-`div` ändern in:

```tsx
    <div ref={containerRef} className="flex min-h-0 flex-1 flex-col overflow-hidden" style={{ gap }}>
```

(Das bisherige `gap-[11px]` in der className entfällt; der Standardwert behält das bisherige Verhalten für Fahrzeugliste und Facebook.) Den Kommentar in `measure()` ("gap-[11px]") auf "den gesetzten gap" anpassen.

- [ ] **Step 3: `event-row.tsx` schreiben**

```tsx
import { MONTH_SHORT } from '@/lib/format';

const WEEKDAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export interface DashboardEventRowProps {
  event: { id: string; title: string; location: string | null; startsAt: Date; endsAt: Date; allDay: boolean };
  /** Farbstreifen links (Kategorie-/Ebenenfarbe, vom Aufrufer bestimmt). */
  color: string;
}

function formatEventTime(startsAt: Date, endsAt: Date, allDay: boolean): { top: string; bottom: string } {
  if (allDay) {
    return { top: startsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' }), bottom: 'ganztags' };
  }
  const start = startsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  const end = endsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  return { top: start, bottom: `bis ${end}` };
}

/**
 * Kompakte Termin-Zeile (Dashboard V2): Abstände fluid per clamp(), Titel und Ort einzeilig mit Ellipse.
 * Der Datumsblock (Tag, Wochentag, Monatskürzel) bleibt bewusst unverändert wie zuvor.
 */
export function DashboardEventRow({ event, color }: DashboardEventRowProps) {
  const time = formatEventTime(event.startsAt, event.endsAt, event.allDay);
  return (
    <div
      className="flex items-center rounded-xl bg-white shadow-sm"
      style={{
        borderLeft: `5px solid ${color}`,
        gap: 'clamp(14px, 0.95vw, 22px)',
        padding: 'clamp(8px, 0.6vw, 16px) clamp(14px, 0.95vw, 24px)',
      }}
    >
      <div className="w-[74px] flex-none text-center">
        <div className="text-[40px] font-bold leading-none" style={{ fontFamily: "'Barlow Condensed', sans-serif" }}>
          {String(event.startsAt.getDate()).padStart(2, '0')}
        </div>
        <div className="dash-section-label mt-1 font-semibold uppercase tracking-[0.09em] text-[#6c6c70]">
          {WEEKDAY_SHORT[event.startsAt.getDay()]}
        </div>
        <div className="dash-section-label font-semibold uppercase tracking-[0.09em] text-[#1c1c1e]">
          {MONTH_SHORT[event.startsAt.getMonth()]}
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="dash-event-title truncate font-semibold leading-tight">{event.title}</div>
        {event.location && <div className="dash-event-sub mt-0.5 truncate leading-tight text-[#6c6c70]">{event.location}</div>}
      </div>
      <div className="flex-none text-right">
        <div className="dash-event-time font-semibold leading-none">{time.top}</div>
        <div className="dash-event-sub mt-1.5 leading-none text-[#6c6c70]">{time.bottom}</div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Seite umstellen (nur die Zeile)**

In `page.tsx`: Import `import { DashboardEventRow } from '@/components/dashboard/event-row';`; die Konstante `WEEKDAY_SHORT`, die Funktion `formatEventTime` und den Import `MONTH_SHORT` entfernen, falls sie nach der Änderung nirgends mehr in der Datei gebraucht werden (`formatBookingDate`/`formatBookingTimeRange` bleiben). Den Inhalt der `HeightFittedList` in Spalte 1 ersetzen:

```tsx
            <HeightFittedList minVisible={4} maxVisible={10} gap="clamp(6px, 0.42vw, 12px)">
              {events.map((event) => {
                const color =
                  event.category === 'ALLGEMEIN' && event.isDistrictWide
                    ? DISTRICT_WIDE_COLOR
                    : event.isSectionWide && event.category === 'ALLGEMEIN'
                      ? SECTION_WIDE_COLOR
                      : CATEGORY_COLOR[event.category];
                return <DashboardEventRow key={event.id} event={event} color={color} />;
              })}
            </HeightFittedList>
```

- [ ] **Step 5: Prüfen**

Run: `npx tsc --noEmit` → keine Fehler. Run: `npm run build` → erfolgreich (Build kann einige Minuten dauern; Timeout 10 min).
Optional: Dashboard serverseitig abrufen, sofern ein lokaler Dev-Server und ein Token vorhanden sind (sonst entfällt das; die Sichtprüfung erfolgt auf DEV).

---

### Task 7: Dashboard – Schwarzes Brett, Diensteinteilung und die drei Layout-Fälle

**Files:**
- Modify: `src/app/globals.css`
- Create: `src/components/dashboard/bulletin-board.tsx`
- Create: `src/components/dashboard/monthly-duties.tsx`
- Modify: `src/app/dashboard/[token]/page.tsx`

**Interfaces:**
- Consumes: `renderBulletinDoc`, `BulletinClassNames` (Task 2), `parseBulletinDoc`, `isBulletinEmpty` (Task 2), `getCurrentMonthlyDuty` (Task 3), `currentMonthVienna`, `monthLabel` (Task 2), `DashboardEventRow` und `HeightFittedList` mit `gap` (Task 6), Prisma-Felder (Task 1).
- Produces: `BulletinBoard({ doc, updatedAt, updatedByName })`, `MonthlyDuties({ monthLabel, vehicleCleaning, socialEvening })`.

- [ ] **Step 1: Schriftklassen**

In `globals.css` bei den `.dash-*`-Klassen anfügen:

```css
.dash-brett-heading {
  font-size: clamp(18px, 1.15vw, 28px);
}
.dash-brett-text {
  font-size: clamp(15px, 0.95vw, 23px);
}
.dash-duty-value {
  font-size: clamp(17px, 1.05vw, 26px);
}
```

- [ ] **Step 2: `bulletin-board.tsx` (Server-Komponente)**

```tsx
import { renderBulletinDoc, type BulletinClassNames } from '@/lib/dashboard/bulletin-render';

const BRETT_CLASSES: BulletinClassNames = {
  h3: 'dash-brett-heading mb-2 font-bold leading-tight text-white',
  p: 'dash-brett-text mb-2.5 leading-[1.45] text-[#e5e5ea]',
  ul: 'dash-brett-text mb-3 list-disc pl-[1.3em] leading-[1.45] text-[#e5e5ea]',
  li: '',
  strong: 'font-bold text-white',
  em: 'italic',
};

interface BulletinBoardProps {
  doc: unknown;
  updatedAt: Date | null;
  updatedByName: string | null;
}

/** Schwarzes Brett (Dashboard V2): dunkle Karte, nimmt die Resthöhe, unten Verlauf statt Scrollen. */
export function BulletinBoard({ doc, updatedAt, updatedByName }: BulletinBoardProps) {
  const changed = updatedAt
    ? `geändert ${updatedAt.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Vienna' })}${
        updatedByName ? ` · ${updatedByName}` : ''
      }`
    : null;

  return (
    // Kein min-h-0 am Wurzel-div: seine Mindesthöhe (Kopfzeile + Mindesthöhe der Karte) soll die Karte vor dem Zusammendrücken schützen.
    <div className="mt-1.5 flex flex-1 flex-col gap-3">
      <div className="flex flex-none items-baseline justify-between">
        <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Schwarzes Brett</span>
        {changed && <span className="dash-secondary text-[#6c6c70]">{changed}</span>}
      </div>
      <div
        className="relative flex-1 overflow-hidden rounded-xl bg-[#1c1c1e]"
        style={{ minHeight: 'clamp(110px, 12vh, 260px)', padding: 'clamp(16px, 1.25vw, 30px)' }}
      >
        {renderBulletinDoc(doc, BRETT_CLASSES)}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-9"
          style={{ background: 'linear-gradient(rgba(28,28,30,0), #1c1c1e)' }}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: `monthly-duties.tsx` (Server-Komponente)**

```tsx
interface MonthlyDutiesProps {
  monthLabel: string;
  vehicleCleaning: string | null;
  socialEvening: string | null;
}

function DutyTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white px-[18px] py-[14px] shadow-sm" style={{ borderTop: '4px solid #1c1c1e' }}>
      <div className="dash-section-label mb-2 font-semibold uppercase tracking-[0.1em] text-[#6c6c70]">{label}</div>
      <div className="dash-duty-value line-clamp-2 font-semibold leading-[1.3]">{value}</div>
    </div>
  );
}

/** Diensteinteilung (Dashboard V2): zwei Kacheln; ein leeres Feld lässt seine Kachel entfallen (die andere füllt die Breite). */
export function MonthlyDuties({ monthLabel, vehicleCleaning, socialEvening }: MonthlyDutiesProps) {
  const tiles = [
    vehicleCleaning ? { key: 'cleaning', label: 'Fahrzeugreinigung', value: vehicleCleaning } : null,
    socialEvening ? { key: 'evening', label: 'Kameradschaftsabend', value: socialEvening } : null,
  ].filter((tile): tile is { key: string; label: string; value: string } => tile !== null);
  if (tiles.length === 0) return null;

  return (
    <div className="mt-1.5 flex flex-none flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Diensteinteilung</span>
        <span className="dash-secondary text-[#6c6c70]">{monthLabel}</span>
      </div>
      <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
        {tiles.map((tile) => (
          <DutyTile key={tile.key} label={tile.label} value={tile.value} />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Daten in `page.tsx` laden**

Imports ergänzen: `BulletinBoard`, `MonthlyDuties` (aus `@/components/dashboard/...`), `parseBulletinDoc`, `isBulletinEmpty` (`@/lib/dashboard/bulletin-doc`), `getCurrentMonthlyDuty` (`@/lib/dashboard/module-store`), `currentMonthVienna`, `monthLabel` (`@/lib/dashboard/duty-months`). Im `organizationFull`-`select` ergänzen: `featureBulletinBoard: true, featureMonthlyDuties: true, bulletinBoard: true, bulletinUpdatedAt: true, bulletinUpdatedByName: true`. Nach `if (!organizationFull) { notFound(); }` und der Definition von `now` einfügen:

```ts
  // Dashboard V2: "aktiv" = Schalter an UND Inhalt vorhanden; sonst verhält sich das Modul wie "aus" (nie eine leere Karte).
  // Ein nicht mehr zum Schema passendes Brett-Dokument blendet das Brett aus, statt den Kiosk-Bildschirm zu stören.
  const bulletinParsed = organizationFull.featureBulletinBoard && organizationFull.bulletinBoard ? parseBulletinDoc(organizationFull.bulletinBoard) : null;
  const bulletinDoc = bulletinParsed?.ok && !isBulletinEmpty(bulletinParsed.doc) ? bulletinParsed.doc : null;
  const duty = organizationFull.featureMonthlyDuties ? await getCurrentMonthlyDuty(valid.organizationId, now) : null;
  const showBulletin = bulletinDoc !== null;
  const showDuties = Boolean(duty && (duty.vehicleCleaning || duty.socialEvening));
  // Brett aktiv: nur die ersten 5 Termine (serverseitig gekürzt).
  const visibleEvents = showBulletin ? events.slice(0, 5) : events;
```

- [ ] **Step 5: Spalte 1 neu aufbauen**

Den Block "Spalte 1: Termine" (vom Kommentar bis zum schließenden `</div>` der Spalte) ersetzen durch:

```tsx
        {/* ---------- Spalte 1: Termine (+ Schwarzes Brett, Diensteinteilung) ---------- */}
        <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
          <div className="flex items-baseline justify-between">
            <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Kommende Termine</span>
            <span className="dash-secondary text-[#6c6c70]">{monthLabel}</span>
          </div>
          {visibleEvents.length === 0 ? (
            <div className="rounded-xl bg-white p-5 text-[#6c6c70] shadow-sm">Keine kommenden Termine.</div>
          ) : (
            // Brett aktiv: Termine nur so hoch wie nötig (schrumpfbar, damit das Brett seine Mindesthöhe behält);
            // sonst füllen sie die Spalte (bzw. den Rest über der Diensteinteilung).
            <div className={`flex min-h-0 flex-col ${showBulletin ? 'flex-[0_1_auto]' : 'flex-1'}`}>
              <HeightFittedList
                minVisible={showBulletin ? 3 : 4}
                maxVisible={showBulletin ? 5 : 10}
                gap="clamp(6px, 0.42vw, 12px)"
              >
                {visibleEvents.map((event) => {
                  const color =
                    event.category === 'ALLGEMEIN' && event.isDistrictWide
                      ? DISTRICT_WIDE_COLOR
                      : event.isSectionWide && event.category === 'ALLGEMEIN'
                        ? SECTION_WIDE_COLOR
                        : CATEGORY_COLOR[event.category];
                  return <DashboardEventRow key={event.id} event={event} color={color} />;
                })}
              </HeightFittedList>
            </div>
          )}
          {showBulletin && (
            <BulletinBoard doc={bulletinDoc} updatedAt={organizationFull.bulletinUpdatedAt} updatedByName={organizationFull.bulletinUpdatedByName} />
          )}
          {showDuties && duty && (
            <MonthlyDuties monthLabel={monthLabel_(currentMonthVienna(now))} vehicleCleaning={duty.vehicleCleaning} socialEvening={duty.socialEvening} />
          )}
        </div>
```

Namenskollision beachten: in der Seite existiert bereits die lokale Variable `monthLabel` (String des Termin-Kopfs). Den Import deshalb umbenennen: `import { currentMonthVienna, monthLabel as dutyMonthLabel } from '@/lib/dashboard/duty-months';` und im JSX `dutyMonthLabel(currentMonthVienna(now))` statt `monthLabel_(…)` verwenden.

Hinweis zum Fall "nur Diensteinteilung": der Termin-Wrapper hat dann `flex-1` und `HeightFittedList` (min 4, max 10) füllt den Rest über der Diensteinteilung; im Fall "Brett" ist der Wrapper `flex-[0_1_auto]`, das Brett (`flex-1`) bekommt die Resthöhe.

- [ ] **Step 6: Prüfen**

Run: `npx tsc --noEmit` → keine Fehler. Run: `npx vitest run` → alle Unit-Tests PASS. Run: `npm run build` → erfolgreich.
Serverseitiger Rendertest der drei Fälle, falls ein lokaler Dev-Server läuft (`npm run dev`) und lokal ein `DashboardToken` existiert; sonst entfällt das und die Sicht-/Auflösungsprüfung (1366×768, 1920×1080, 2560×1440, 3840×2160) erfolgt auf DEV. Insbesondere dort bestätigen: kein Text unter 14 px, Brett behält Mindesthöhe, Termine geben Zeilen ab, kein Scrollbalken.

---

### Task 8: Dokumentation und Gesamtverifikation

**Files:**
- Modify: `src/app/dashboard/CLAUDE.md`
- Modify: `src/app/(app)/meine-feuerwehr/CLAUDE.md`
- Modify: `CLAUDE.md` (Stack-Liste)

**Interfaces:** keine neuen.

- [ ] **Step 1: `src/app/dashboard/CLAUDE.md` ergänzen**

Am Ende einen Abschnitt "Dashboard V2 (2026-12-08): Schwarzes Brett, Diensteinteilung, kompakte Termine" anhängen. Inhalt (auf Deutsch, in der Stilistik der Datei): die zwei Module je Feuerwehr, Default aus, Abschalten ändert nur das Flag; "aktiv" = Schalter an und Inhalt vorhanden; die drei Layout-Fälle (Tabelle aus der Spec §6.1) samt der Schrumpf-Mechanik im Brett-Fall (Termin-Wrapper `flex-[0_1_auto]`, Brett-Mindesthöhe `clamp(110px,12vh,260px)`, Kappung auf 5 Termine serverseitig in der Seite); Brett wird als Tiptap-JSON gespeichert, mit `bulletin-doc.ts` (zod-Allowlist, 600 Zeichen, gemeinsame Zählfunktion) validiert und von `bulletin-render.tsx` zu React-Elementen gerendert (**kein HTML-String, kein `dangerouslySetInnerHTML`, kein sanitize-html** - die Abnahme "keine verbotenen Elemente" gilt dadurch konstruktiv; unbekannte Knoten werden ignoriert); ein nicht mehr passendes gespeichertes Dokument blendet das Brett aus statt den Kiosk zu stören; `currentMonthVienna()` (Intl, Europe/Vienna) bestimmt den Dienst-Monat, der 5-Minuten-Reload erledigt den Monatswechsel; die kompakte `DashboardEventRow` (Datumsblock bewusst unverändert, abweichend vom Mockup, das nur Tag + Wochentag zeigt); `HeightFittedList` hat die Prop `gap`. Verifikationsstand: lokal nur tsc/Build/Unit-/DB-Tests; Editor-Bedienung und die vier Auflösungen sind auf DEV zu prüfen. Mockup-Quelle: Claude-Design-Projekt `cabb2cb1-85d4-4829-a3a4-eb667d733949` (Dashboard-Mockup ausgelesen; das Verwaltungs-Mockup lag nicht vor).

- [ ] **Step 2: `src/app/(app)/meine-feuerwehr/CLAUDE.md` ergänzen**

Im Abschnitt "Funktionsschalter je Heimatfeuerwehr (Atemschutz/Facebook)" am Ende zwei Stichpunkte anfügen: (a) die zwei neuen Schalter `featureBulletinBoard`/`featureMonthlyDuties` (Default `false`), die Logik liegt in `lib/heimatfeuerwehr/features.ts` (`setOrganizationFeatureAs`, testbar ohne Sitzung; die Server Action ist ein dünner Wrapper) und die Bearbeitungsbereiche stehen als Slots (`bulletinSlot`/`dutiesSlot`) unter den jeweiligen Zeilen von `FunktionenCard`, nur sichtbar wenn das Modul an ist; (b) Speichern über `lib/dashboard/module-store.ts` (`saveBulletinBoardAs`, `saveMonthlyDutyAs`, je mit `canManageHeimatfeuerwehrFor`), Diensteinteilung nur für aktuellen Monat + 2 (Server prüft), Brett-Editor mit explizitem Speichern (kein Autosave), `beforeunload` fängt nur Tab-Schließen/Neuladen ab, nicht die Navigation innerhalb der App.

- [ ] **Step 3: `CLAUDE.md` (Root)**

In der Stack-Aufzählung im Abschnitt "Architecture" bei den Bibliotheken einen Eintrag ergänzen: `@tiptap/react` + `@tiptap/starter-kit` (+ `@tiptap/pm`) für den Editor des Schwarzen Bretts in `/admin/heimatfeuerwehr` (nur Fett, Kursiv, Überschrift h3, Aufzählung; Anzeige läuft über einen eigenen Renderer, nicht über Tiptaps HTML-Ausgabe).

- [ ] **Step 4: Gesamtverifikation**

Run (alle müssen grün sein):
```
npx tsc --noEmit
npx vitest run
npx vitest run --config vitest.db.config.ts src/lib/heimatfeuerwehr/features.db.test.ts src/lib/dashboard/module-store.db.test.ts src/lib/dashboard/data.db.test.ts
npm run build
```
Zusätzlich: `git status --short` zeigt nur die erwarteten Dateien dieses Plans (plus die drei vorbestehenden `android/`-Änderungen und die Spec), und `git diff --stat -- package.json package-lock.json` zeigt nur die drei Tiptap-Pakete.
