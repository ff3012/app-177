import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { loadUserFeedEvents } from './user-feed';

// Nur gegen die LOKALE Entwicklungsdatenbank ausführen (siehe vitest.db.config.ts).
const RUN = `feed-${Date.now()}`;
const NOW = new Date();
const day = (offset: number) => new Date(NOW.getTime() + offset * 86_400_000);

let abschnittId = '';
let otherAbschnittId = '';
let ownOrgId = '';
let siblingOrgId = '';
let foreignOrgId = '';
let group1Id = '';
let group2Id = '';
let jugendId = '';
let schadstoffId = '';
let creatorId = '';
const userIds: string[] = [];
const eventIds: string[] = [];

async function mkUser(suffix: string, data: Record<string, unknown> = {}) {
  const user = await prisma.user.create({
    data: {
      email: `${RUN}-${suffix}@example.local`,
      passwordHash: 'x',
      firstName: 'Vor',
      lastName: suffix,
      homeOrganizationId: ownOrgId,
      ...data,
    },
  });
  userIds.push(user.id);
  return user;
}

async function mkEvent(title: string, data: Record<string, unknown>) {
  const event = await prisma.event.create({
    data: {
      title: `${RUN} ${title}`,
      startsAt: day(5),
      endsAt: day(5.1),
      organizationId: ownOrgId,
      createdById: creatorId,
      ...data,
    },
  });
  eventIds.push(event.id);
  return event;
}

const titles = (events: { title: string }[]) => events.map((e) => e.title.replace(`${RUN} `, '')).sort();

beforeAll(async () => {
  abschnittId = (await prisma.organization.create({ data: { name: `${RUN}-abs`, nummer: `${RUN}-abs`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  otherAbschnittId = (await prisma.organization.create({ data: { name: `${RUN}-abs2`, nummer: `${RUN}-abs2`, type: 'ABSCHNITTSKOMMANDO' } })).id;
  ownOrgId = (await prisma.organization.create({ data: { name: `${RUN}-own`, nummer: `${RUN}-own`, type: 'FEUERWEHR', parentId: abschnittId } })).id;
  siblingOrgId = (await prisma.organization.create({ data: { name: `${RUN}-sib`, nummer: `${RUN}-sib`, type: 'FEUERWEHR', parentId: abschnittId } })).id;
  foreignOrgId = (await prisma.organization.create({ data: { name: `${RUN}-foreign`, nummer: `${RUN}-foreign`, type: 'FEUERWEHR', parentId: otherAbschnittId } })).id;
  group1Id = (await prisma.droneGroup.create({ data: { name: `${RUN}-g1`, organizationId: abschnittId } })).id;
  group2Id = (await prisma.droneGroup.create({ data: { name: `${RUN}-g2`, organizationId: otherAbschnittId } })).id;
  jugendId = (await prisma.sondergruppe.create({ data: { name: `${RUN}-Jugend`, sortOrder: 900_000 + (Date.now() % 90_000) } })).id;
  schadstoffId = (await prisma.sondergruppe.create({ data: { name: `${RUN}-Schadstoff`, sortOrder: 990_000 + (Date.now() % 9_000) } })).id;
  creatorId = (await mkUser('creator')).id;

  await mkEvent('eigene-ff', {});
  await mkEvent('abschnitt-sibling', { organizationId: siblingOrgId, isSectionWide: true });
  await mkEvent('nur-sibling', { organizationId: siblingOrgId });
  await mkEvent('fremder-abschnitt-sectionwide', { organizationId: foreignOrgId, isSectionWide: true });
  await mkEvent('bezirksweit', { organizationId: foreignOrgId, isDistrictWide: true });
  await mkEvent('drohne-g1', { category: 'DROHNENGRUPPE', droneGroupId: group1Id, organizationId: abschnittId });
  await mkEvent('drohne-g2', { category: 'DROHNENGRUPPE', droneGroupId: group2Id, organizationId: otherAbschnittId });
  await mkEvent('drohne-bezirk', { category: 'DROHNENGRUPPE', droneGroupId: null, organizationId: abschnittId });
  // Drohnen-Termin der EIGENEN Organisation: der Own-Org-Zweig der Query kennt keine Kategorie -> Nachfilter muss greifen.
  await mkEvent('drohne-eigene-org-g2', { category: 'DROHNENGRUPPE', droneGroupId: group2Id, organizationId: ownOrgId });
  await mkEvent('jugend', { sondergruppeId: jugendId });
  await mkEvent('schadstoff', { sondergruppeId: schadstoffId });
  await mkEvent('vor-60-tagen', { startsAt: day(-60), endsAt: day(-59.9) });
  await mkEvent('vor-120-tagen', { startsAt: day(-120), endsAt: day(-119.9) });
});

afterAll(async () => {
  await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  await prisma.drohnengruppeMembership.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.sondergruppe.deleteMany({ where: { id: { in: [jugendId, schadstoffId] } } });
  await prisma.droneGroup.deleteMany({ where: { id: { in: [group1Id, group2Id] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ownOrgId, siblingOrgId, foreignOrgId] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [abschnittId, otherAbschnittId] } } });
});

describe('loadUserFeedEvents', () => {
  it('Mitglied ohne Drohnengruppe und ohne Auswahl: eigene FF, Abschnitt, Bezirk, Zeitfenster; keine Sondergruppen, keine Drohnen', async () => {
    const user = await mkUser('plain');
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result).toEqual(['abschnitt-sibling', 'bezirksweit', 'eigene-ff', 'vor-60-tagen']);
  });

  it('Sondergruppen: gespeicherte Auswahl blendet nur die genannten aus (Schadstoffgruppe abonniert = nicht ausgeblendet)', async () => {
    const user = await mkUser('auswahl', { ausgeblendeteSondergruppenIds: [jugendId] });
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result).toContain('schadstoff');
    expect(result).not.toContain('jugend');
  });

  it('Filteränderung wirkt beim nächsten Abruf', async () => {
    const user = await mkUser('wechsel', { ausgeblendeteSondergruppenIds: [jugendId, schadstoffId] });
    const before = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(before).not.toContain('schadstoff');
    await prisma.user.update({ where: { id: user.id }, data: { ausgeblendeteSondergruppenIds: [jugendId] } });
    const after = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(after).toContain('schadstoff');
  });

  it('Drohnengruppen-Mitglied sieht eigene Gruppe und bezirksweite Drohnen-Termine, nie die einer fremden Gruppe', async () => {
    const user = await mkUser('pilot');
    await prisma.drohnengruppeMembership.create({ data: { userId: user.id, droneGroupId: group1Id, role: 'PILOT' } });
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result).toContain('drohne-g1');
    expect(result).toContain('drohne-bezirk');
    expect(result).not.toContain('drohne-g2');
    expect(result).not.toContain('drohne-eigene-org-g2');
  });

  it('Nicht-Mitglied der Drohnengruppe sieht keinen Drohnen-Termin, auch nicht den der eigenen Organisation', async () => {
    const user = await mkUser('nichtpilot');
    const result = titles((await loadUserFeedEvents(user.id, NOW)).filter((e) => e.title.startsWith(RUN)));
    expect(result.filter((t) => t.startsWith('drohne'))).toEqual([]);
  });

  it('unbekannte Benutzer-ID liefert eine leere Liste', async () => {
    expect(await loadUserFeedEvents('gibt-es-nicht', NOW)).toEqual([]);
  });
});
