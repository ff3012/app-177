import { describe, expect, it } from 'vitest';
import { getUserStatus } from '@/lib/auth/user-status';
import { ANONYMIZED_FIRST_NAME, ANONYMIZED_LAST_NAME, buildAnonymizedUserData, checkAccountDeletionAllowed } from './anonymize';

describe('buildAnonymizedUserData', () => {
  const data = buildAnonymizedUserData('user123', 'hash-of-random-secret');

  it('entfernt Name, Kontaktdaten und Zugang, das Konto wird deaktiviert', () => {
    expect(data.firstName).toBe(ANONYMIZED_FIRST_NAME);
    expect(data.lastName).toBe(ANONYMIZED_LAST_NAME);
    expect(data.phone).toBeNull();
    expect(data.stbNr).toBeNull();
    expect(data.isActive).toBe(false);
    expect(data.passwordHash).toBe('hash-of-random-secret');
  });

  it('markiert das Konto als DEAKTIVIERT (passwordChangedAt gesetzt), nicht als noch nie aktiviertes INAKTIV', () => {
    // INAKTIV-Benutzer bleiben in Atemschutz-/Drohnengruppen-Listen sichtbar (siehe NOT_DEACTIVATED_WHERE),
    // ein gelöschtes Konto darf dort nie auftauchen.
    const now = new Date('2026-12-08T10:00:00Z');
    const result = buildAnonymizedUserData('user123', 'h', now);
    expect(result.passwordChangedAt).toEqual(now);
    expect(getUserStatus(result)).toBe('DEAKTIVIERT');
  });

  it('vergibt eine eindeutige, nicht zustellbare E-Mail-Adresse, damit die echte Adresse wieder frei wird', () => {
    expect(data.email).toBe('geloescht-user123@geloescht.invalid');
    expect(buildAnonymizedUserData('other', 'x').email).not.toBe(data.email);
  });

  it('löscht die Atemschutz-Gesundheitsdaten', () => {
    expect(data.istAtemschutzgeraeteTraeger).toBe(false);
    expect(data.atemschutzUntersuchungAm).toBeNull();
    expect(data.atemschutzGueltigBis).toBeNull();
    expect(data.atemschutzFinnentestAm).toBeNull();
    expect(data.atemschutzTauglichkeitsart).toBeNull();
    expect(data.atemschutzFinnentestTauglichkeitsart).toBeNull();
  });

  it('entzieht alle Sonderrechte und löst Dienstgrad und zweite Heimatfeuerwehr', () => {
    expect(data.isBezirksAdmin).toBe(false);
    expect(data.isBezirksDrohnenAdmin).toBe(false);
    expect(data.mcpAccess).toBe('NONE');
    expect(data.dienstgradId).toBeNull();
    expect(data.secondaryOrganizationId).toBeNull();
    expect(data.secondaryDienstgradId).toBeNull();
    expect(data.ausgeblendeteSondergruppenIds).toEqual([]);
  });
});

describe('checkAccountDeletionAllowed', () => {
  it('erlaubt ein normales Mitglied', () => {
    expect(checkAccountDeletionAllowed({ isBezirksAdmin: false, otherActiveBezirksAdmins: 0 })).toEqual({ allowed: true });
  });

  it('sperrt den letzten Bezirksadmin', () => {
    const result = checkAccountDeletionAllowed({ isBezirksAdmin: true, otherActiveBezirksAdmins: 0 });
    expect(result.allowed).toBe(false);
    expect(result.allowed === false && result.reason).toMatch(/Bezirksadmin/);
  });

  it('erlaubt einen Bezirksadmin, wenn es noch einen weiteren aktiven gibt', () => {
    expect(checkAccountDeletionAllowed({ isBezirksAdmin: true, otherActiveBezirksAdmins: 1 })).toEqual({ allowed: true });
  });
});
