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
 * der Haupt-CLAUDE.md, Abschnitt "Bezirk / Abschnitt / Feuerwehr hierarchy + Drohnengruppen"): eigene Heimat-Organisation, abschnittsweit im eigenen Abschnitt, bezirksweit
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

/**
 * Lädt die Feed-Termine eines Benutzers live aus dem aktuellen Datenbankzustand.
 * Voraussetzung: Der Aufrufer (die Feed-Route) hat inaktive Benutzer bereits behandelt - diese Funktion prüft
 * `isActive` NICHT.
 */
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
