import { describe, expect, it } from 'vitest';
import type { SessionUser } from '@/types/next-auth';
import { buildUserEventsWhere, isHiddenBySondergruppeFilter, isVisibleInUserFeed } from './user-feed';

const NOW = new Date('2026-12-08T10:00:00Z');

function viewer(overrides: Partial<SessionUser> = {}): SessionUser {
  return {
    id: 'u1',
    email: 'u@example.local',
    name: 'U',
    homeOrganizationId: 'ff-1',
    homeOrganizationType: 'FEUERWEHR',
    secondaryOrganizationId: null,
    homeAbschnittOrganizationId: 'abs-1',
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

describe('isHiddenBySondergruppeFilter', () => {
  const active = ['jugend', 'schadstoff', 'afkdo'];

  it('Termine ohne Sondergruppe sind nie ausgeblendet', () => {
    expect(isHiddenBySondergruppeFilter(null, [], active)).toBe(false);
    expect(isHiddenBySondergruppeFilter(null, ['jugend'], active)).toBe(false);
  });

  it('leere Auswahl = Opt-in-Standard: alle aktiven Sondergruppen sind ausgeblendet', () => {
    expect(isHiddenBySondergruppeFilter('jugend', [], active)).toBe(true);
    expect(isHiddenBySondergruppeFilter('schadstoff', [], active)).toBe(true);
  });

  it('leere Auswahl + inaktive Sondergruppe: nicht ausgeblendet (wie im Client)', () => {
    expect(isHiddenBySondergruppeFilter('alt', [], active)).toBe(false);
  });

  it('gespeicherte Auswahl blendet genau diese aus, neue Gruppen sind sichtbar', () => {
    const hidden = ['jugend', 'afkdo'];
    expect(isHiddenBySondergruppeFilter('jugend', hidden, active)).toBe(true);
    expect(isHiddenBySondergruppeFilter('afkdo', hidden, active)).toBe(true);
    expect(isHiddenBySondergruppeFilter('schadstoff', hidden, active)).toBe(false);
    expect(isHiddenBySondergruppeFilter('neu', hidden, [...active, 'neu'])).toBe(false);
  });
});

describe('isVisibleInUserFeed', () => {
  it('ALLGEMEIN ist immer sichtbar', () => {
    expect(isVisibleInUserFeed({ category: 'ALLGEMEIN', droneGroupId: null }, viewer())).toBe(true);
  });

  it('DROHNENGRUPPE nur für Modul-Mitglieder und nur eigene Gruppe oder bezirksweit', () => {
    const nonMember = viewer();
    const member = viewer({ isDrohnengruppeMember: true, droneGroupId: 'g1' });
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: null }, nonMember)).toBe(false);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: 'g1' }, nonMember)).toBe(false);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: 'g1' }, member)).toBe(true);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: null }, member)).toBe(true);
    expect(isVisibleInUserFeed({ category: 'DROHNENGRUPPE', droneGroupId: 'g2' }, member)).toBe(false);
  });
});

describe('buildUserEventsWhere', () => {
  it('enthält ohne Drohnenmodul genau die drei ALLGEMEIN-Zweige und das 90-Tage-Fenster', () => {
    const where = buildUserEventsWhere(viewer(), NOW);
    expect(where.endsAt).toEqual({ gte: new Date('2026-09-09T10:00:00Z') });
    const or = where.OR as unknown[];
    expect(or).toHaveLength(3);
    expect(or[0]).toEqual({ organizationId: 'ff-1' });
    expect(or[1]).toEqual({
      isSectionWide: true,
      organization: { OR: [{ id: 'abs-1' }, { parentId: 'abs-1' }] },
    });
    expect(or[2]).toEqual({ category: 'ALLGEMEIN', isDistrictWide: true });
  });

  it('fügt für Drohnenmodul-Mitglieder den Drohnengruppen-Zweig hinzu', () => {
    const where = buildUserEventsWhere(viewer({ isDrohnengruppeMember: true, droneGroupId: 'g1' }), NOW);
    const or = where.OR as unknown[];
    expect(or).toHaveLength(4);
    expect(or[3]).toEqual({ category: 'DROHNENGRUPPE', OR: [{ droneGroupId: 'g1' }, { droneGroupId: null }] });
  });
});
