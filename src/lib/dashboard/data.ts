import { prisma } from '@/lib/db/prisma';
import { getAbschnittOrganizationId } from '@/lib/organizations/abschnitt';

// Obere clamp-Grenze aus Design-Spec §4 ("Termine 4-10") - der Server liefert das Maximum, die
// HeightFittedList-Komponente (Task 5) blendet je nach gemessener Höhe den Überhang clientseitig aus.
const MAX_EVENTS = 10;
const MAX_VEHICLE_BOOKINGS = 8;
const VEHICLE_BOOKING_WINDOW_DAYS = 30;

export interface DashboardEvent {
  id: string;
  title: string;
  location: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  category: 'ALLGEMEIN' | 'DROHNENGRUPPE';
  isSectionWide: boolean;
  isDistrictWide: boolean;
}

/** Kommende Termine der eigenen Heimatfeuerwehr + Abschnitt-weite + Bezirk-weite + Drohnengruppe, OHNE
 * RSVP-Felder (Design-Spec §3: "Ohne RSVP-Felder"). Anders als die normale Kalenderansicht wird die
 * Drohnengruppe-Kategorie hier NICHT nach canViewDroneModule gefiltert - der Dashboard-Screen hat
 * keinen Viewer mit eigenen Rechten, er zeigt alle Kategorien der eigenen Org/des Abschnitts. Die
 * dritte OR-Bedingung (isDistrictWide) ist unabhängig von organizationId/Abschnitt - dieser
 * Dashboard-Screen war der sechste, ursprünglich übersehene Aufrufsstelle der ALLGEMEIN-
 * Sichtbarkeitsregel, siehe die Aufrufsstellen-Liste im Root-CLAUDE.md. */
export async function getDashboardEvents(organizationId: string): Promise<DashboardEvent[]> {
  const now = new Date();
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { type: true, id: true, parentId: true },
  });
  const abschnittOrganizationId = getAbschnittOrganizationId(organization);

  return prisma.event.findMany({
    where: {
      startsAt: { gte: now },
      // Fahrzeug-Buchungen stehen als geschützte Kalender-Termine in der Datenbank (Event.vehicleBookingId),
      // haben aber ihre eigene Ansicht "Ausgeborgte Fahrzeuge" - hier würden sie nur doppelt erscheinen.
      vehicleBookingId: null,
      OR: [
        { organizationId },
        {
          isSectionWide: true,
          organization: { OR: [{ id: abschnittOrganizationId }, { parentId: abschnittOrganizationId }] },
        },
        { category: 'ALLGEMEIN' as const, isDistrictWide: true },
      ],
    },
    orderBy: { startsAt: 'asc' },
    take: MAX_EVENTS,
    select: {
      id: true,
      title: true,
      location: true,
      startsAt: true,
      endsAt: true,
      allDay: true,
      category: true,
      isSectionWide: true,
      isDistrictWide: true,
    },
  });
}

export interface DashboardVehicleBooking {
  id: string;
  startsAt: Date;
  endsAt: Date;
  vehicleTaktischeBezeichnung: string;
  borrowerName: string;
}

/** Ausgeborgte Fahrzeuge der nächsten 30 Tage (Design-Spec §3) - einschließlich einer Buchung, die gerade
 * läuft (Beginn schon vorbei, Ende noch nicht: `endsAt >= now`, nicht `startsAt >= now`; sonst verschwand ein
 * Fahrzeug vom Dashboard, sobald seine Ausleihe begonnen hatte, also genau dann, wenn es tatsächlich
 * ausgeborgt ist). Limit 8 für die Tabelle - die
 * Gesamtzahl (ohne Limit) liefert getUpcomingVehicleBookingsCount() separat für die Fußzeile. Nur
 * GENEHMIGT: eine noch nicht (oder nicht mehr) freigegebene Reservierung ist für den öffentlichen
 * Kiosk-Screen nicht "die Wahrheit" - sie könnte noch abgelehnt werden. */
export async function getDashboardVehicleBookings(organizationId: string): Promise<DashboardVehicleBooking[]> {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + VEHICLE_BOOKING_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const bookings = await prisma.vehicleBooking.findMany({
    where: {
      vehicle: { organizationId },
      status: 'GENEHMIGT',
      endsAt: { gte: now },
      startsAt: { lte: windowEnd },
    },
    orderBy: { startsAt: 'asc' },
    take: MAX_VEHICLE_BOOKINGS,
    include: {
      vehicle: { select: { taktischeBezeichnung: true } },
      user: { select: { firstName: true, lastName: true } },
    },
  });

  return bookings.map((booking) => ({
    id: booking.id,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    vehicleTaktischeBezeichnung: booking.vehicle.taktischeBezeichnung,
    borrowerName: `${booking.user.firstName} ${booking.user.lastName}`,
  }));
}

export async function getUpcomingVehicleBookingsCount(organizationId: string): Promise<number> {
  const now = new Date();
  const windowEnd = new Date(now.getTime() + VEHICLE_BOOKING_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  return prisma.vehicleBooking.count({
    where: {
      vehicle: { organizationId },
      status: 'GENEHMIGT',
      endsAt: { gte: now },
      startsAt: { lte: windowEnd },
    },
  });
}
