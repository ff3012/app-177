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
