import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { deleteAccount } from './delete-account';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `acc-del-${Date.now()}`;
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

let orgId = '';
let vehicleId = '';
const userIds: string[] = [];

async function createUser(suffix: string, extra: Record<string, unknown> = {}) {
  const user = await prisma.user.create({
    data: {
      email: `${RUN}-${suffix}@example.local`,
      passwordHash: 'x',
      firstName: 'Vor',
      lastName: `Nach-${suffix}`,
      phone: '0660 123',
      stbNr: '12345',
      homeOrganizationId: orgId,
      ...extra,
    },
  });
  userIds.push(user.id);
  return user;
}

beforeAll(async () => {
  orgId = (await prisma.organization.create({ data: { name: `${RUN}-org`, nummer: `${RUN}-org`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  vehicleId = (
    await prisma.vehicle.create({
      data: { organizationId: orgId, taktischeBezeichnung: `${RUN}-KDO`, kennzeichen: `${RUN}-KZ`, marke: 'X', typ: 'Y' },
    })
  ).id;
});

afterAll(async () => {
  await prisma.event.deleteMany({ where: { organizationId: orgId } });
  await prisma.vehicleBooking.deleteMany({ where: { vehicleId } });
  await prisma.vehicle.deleteMany({ where: { id: vehicleId } });
  await prisma.membership.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.fcmToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe('deleteAccount', () => {
  it('anonymisiert die Person, entfernt Geräte und Rechte und räumt bevorstehende Reservierungen ab', async () => {
    const user = await createUser('member', { istAtemschutzgeraeteTraeger: true, atemschutzGueltigBis: inDays(100) });
    await prisma.membership.create({ data: { userId: user.id, organizationId: orgId, role: 'ADMIN' } });
    await prisma.fcmToken.create({ data: { userId: user.id, token: `${RUN}-token` } });
    const upcoming = await prisma.vehicleBooking.create({
      data: { vehicleId, userId: user.id, startsAt: inDays(2), endsAt: inDays(2.1) },
    });
    await prisma.event.create({
      data: { title: `${RUN} Fahrzeug`, startsAt: inDays(2), endsAt: inDays(2.1), organizationId: orgId, createdById: user.id, vehicleBookingId: upcoming.id },
    });
    const past = await prisma.vehicleBooking.create({
      data: { vehicleId, userId: user.id, startsAt: inDays(-3), endsAt: inDays(-2.9) },
    });

    const result = await deleteAccount(user.id);
    expect(result).toEqual({ ok: true });

    const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(after.isActive).toBe(false);
    expect(after.firstName).toBe('Gelöschtes');
    expect(after.lastName).toBe('Mitglied');
    expect(after.email).toBe(`geloescht-${user.id}@geloescht.invalid`);
    expect(after.phone).toBeNull();
    expect(after.stbNr).toBeNull();
    expect(after.istAtemschutzgeraeteTraeger).toBe(false);
    expect(after.atemschutzGueltigBis).toBeNull();
    expect(after.passwordHash).not.toBe('x');

    expect(await prisma.membership.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.fcmToken.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.vehicleBooking.findUnique({ where: { id: upcoming.id } })).toBeNull();
    expect(await prisma.event.count({ where: { vehicleBookingId: upcoming.id } })).toBe(0);
    // Vergangene Reservierung bleibt als Nachweis erhalten.
    expect(await prisma.vehicleBooking.findUnique({ where: { id: past.id } })).not.toBeNull();
  });

  it('lehnt einen bereits gelöschten Benutzer ab', async () => {
    const user = await createUser('twice');
    await deleteAccount(user.id);
    const second = await deleteAccount(user.id);
    expect(second.ok).toBe(false);
  });

  it('sperrt den letzten aktiven Bezirksadmin und lässt ihn gehen, sobald ein weiterer existiert', async () => {
    // Alle anderen aktiven Bezirksadmins der lokalen Datenbank dürfen den Test nicht verfälschen: wir zählen nur
    // dann auf "kein weiterer", wenn die Datenbank wirklich keinen hat.
    const existingAdmins = await prisma.user.count({ where: { isBezirksAdmin: true, isActive: true } });
    const admin = await createUser('admin', { isBezirksAdmin: true });
    if (existingAdmins === 0) {
      const blocked = await deleteAccount(admin.id);
      expect(blocked.ok).toBe(false);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: admin.id } })).isActive).toBe(true);
    }
    await createUser('admin2', { isBezirksAdmin: true });
    const allowed = await deleteAccount(admin.id);
    expect(allowed).toEqual({ ok: true });
  });
});
