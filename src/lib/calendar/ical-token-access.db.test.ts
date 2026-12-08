import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@/lib/auth/permissions';
import { prisma } from '@/lib/db/prisma';
import type { SessionUser } from '@/types/next-auth';
import { readIcalTokenAs, regenerateIcalTokenAs } from './ical-token-access';
import { regenerateIcalToken } from './ical-token-store';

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
    // Es muss vorher ein Token existieren, damit "unverändert" etwas aussagt.
    await regenerateIcalToken(targetId);
    const before = await prisma.user.findUnique({ where: { id: targetId }, select: { icalToken: true } });
    expect(before?.icalToken).toBeTruthy();
    await expect(readIcalTokenAs(stranger, targetId)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(regenerateIcalTokenAs(stranger, targetId)).rejects.toBeInstanceOf(ForbiddenError);
    const after = await prisma.user.findUnique({ where: { id: targetId }, select: { icalToken: true } });
    expect(after?.icalToken).toBe(before?.icalToken);
  });

  it('ein normales Mitglied darf nicht', async () => {
    await expect(readIcalTokenAs(actor(), targetId)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('ein Feuerwehr-Admin darf den Link eines Bezirksadmins nicht verwalten', async () => {
    const admin = actor({ feuerwehrAdminOrgIds: [orgId] });
    await expect(readIcalTokenAs(admin, bezirksAdminTargetId)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('unbekanntes Ziel -> Fehler "Benutzer nicht gefunden."', async () => {
    await expect(readIcalTokenAs(actor({ isBezirksAdmin: true }), 'gibt-es-nicht')).rejects.toThrow('Benutzer nicht gefunden.');
  });
});
