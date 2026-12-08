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
    // Erst beide Schalter wirklich einschalten, damit das Abschalten unten eine echte Änderung ist.
    await setOrganizationFeatureAs(admin, orgId, 'BULLETIN_BOARD', true);
    await setOrganizationFeatureAs(admin, orgId, 'MONTHLY_DUTIES', true);
    await setOrganizationFeatureAs(admin, orgId, 'BULLETIN_BOARD', false);
    await setOrganizationFeatureAs(admin, orgId, 'MONTHLY_DUTIES', false);
    const features = await getOrganizationFeatures(orgId);
    expect(features.bulletinBoard).toBe(false);
    expect(features.monthlyDuties).toBe(false);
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
