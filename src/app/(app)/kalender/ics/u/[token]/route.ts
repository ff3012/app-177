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
