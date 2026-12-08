import crypto from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { hashPassword } from '@/lib/password';
import { deleteEventFromGoogleCalendar } from '@/lib/calendar/google-calendar-push';
import { buildAnonymizedUserData, checkAccountDeletionAllowed } from './anonymize';

export type DeleteAccountResult = { ok: true } | { ok: false; error: string };

/**
 * Anonymisiert das Konto (siehe anonymize.ts) und entfernt alles, was nur dieser Person gehört: Geräte für
 * Push, Anmelde-Tokens, KI-App-Verbindungen, Mitgliedschaften, Zusagen, Lesestatus und noch bevorstehende
 * Fahrzeug-Reservierungen (damit kein Fahrzeug für eine gelöschte Person blockiert bleibt). Bereits
 * vergangene Reservierungen, Flüge, Berichte, Termine und Fotos bleiben als Nachweis erhalten, zeigen aber
 * nur noch "Gelöschtes Mitglied".
 *
 * Eine laufende Sitzung endet von selbst: der jwt()-Callback (auth.config.ts) meldet jeden deaktivierten
 * Benutzer bei seiner nächsten Anfrage ab.
 */
export async function deleteAccount(userId: string): Promise<DeleteAccountResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, isActive: true, isBezirksAdmin: true },
  });
  if (!user || !user.isActive) {
    return { ok: false, error: 'Benutzer wurde nicht gefunden.' };
  }

  const otherActiveBezirksAdmins = user.isBezirksAdmin
    ? await prisma.user.count({ where: { isBezirksAdmin: true, isActive: true, id: { not: userId } } })
    : 0;
  const check = checkAccountDeletionAllowed({ isBezirksAdmin: user.isBezirksAdmin, otherActiveBezirksAdmins });
  if (!check.allowed) {
    return { ok: false, error: check.reason };
  }

  // Zufallswert, den niemand kennt: das Konto ist damit auch ohne isActive=false nicht mehr anmeldbar.
  const unusablePasswordHash = await hashPassword(crypto.randomBytes(32).toString('hex'));

  const upcomingBookings = await prisma.vehicleBooking.findMany({
    where: { userId, endsAt: { gt: new Date() } },
    select: { id: true },
  });
  const upcomingBookingIds = upcomingBookings.map((booking) => booking.id);
  const linkedEvents = await prisma.event.findMany({ where: { vehicleBookingId: { in: upcomingBookingIds } } });

  // Best-effort wie überall im Kalender-Rückschreiben: ein Fehler bei Google darf die Löschung nicht blockieren.
  for (const event of linkedEvents) {
    try {
      await deleteEventFromGoogleCalendar(event);
    } catch (error) {
      console.error('Google-Kalender-Eintrag konnte bei Konto-Löschung nicht entfernt werden:', error);
    }
  }

  await prisma.$transaction([
    prisma.event.deleteMany({ where: { vehicleBookingId: { in: upcomingBookingIds } } }),
    prisma.vehicleBooking.deleteMany({ where: { id: { in: upcomingBookingIds } } }),
    prisma.passwordToken.deleteMany({ where: { userId } }),
    prisma.membership.deleteMany({ where: { userId } }),
    prisma.drohnengruppeMembership.deleteMany({ where: { userId } }),
    prisma.pushSubscription.deleteMany({ where: { userId } }),
    prisma.fcmToken.deleteMany({ where: { userId } }),
    prisma.newsRead.deleteMany({ where: { userId } }),
    prisma.terminZusage.deleteMany({ where: { userId } }),
    prisma.oauthToken.deleteMany({ where: { userId } }),
    prisma.oauthAuthorizationCode.deleteMany({ where: { userId } }),
    prisma.user.update({ where: { id: userId }, data: buildAnonymizedUserData(userId, unusablePasswordHash) }),
  ]);

  return { ok: true };
}
