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
