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
