/**
 * Reine Logik der Konto-Löschung (Apple App Store Richtlinie 5.1.1(v): Löschung muss in der App möglich sein).
 *
 * Gelöscht wird ANONYMISIERT statt mit DELETE: Flüge, Berichte, Termine, Dokumente und Fotos verweisen mit
 * Pflicht-Fremdschlüsseln auf den Benutzer (kein ON DELETE), und Flugbuch/Berichte sind Nachweise, die nicht
 * verschwinden dürfen. Die Zeile bleibt, enthält aber keine personenbezogenen Daten mehr.
 */

export const ANONYMIZED_FIRST_NAME = 'Gelöschtes';
export const ANONYMIZED_LAST_NAME = 'Mitglied';

/** Felder, mit denen die User-Zeile überschrieben wird. `passwordHash` ist der Hash eines Zufallswerts. */
export function buildAnonymizedUserData(userId: string, unusablePasswordHash: string, now: Date = new Date()) {
  return {
    // ".invalid" ist laut RFC 2606 garantiert nie zustellbar; die echte Adresse wird dadurch wieder frei.
    email: `geloescht-${userId}@geloescht.invalid`,
    firstName: ANONYMIZED_FIRST_NAME,
    lastName: ANONYMIZED_LAST_NAME,
    phone: null,
    stbNr: null,
    isActive: false,
    passwordHash: unusablePasswordHash,
    // Gesetzt, damit getUserStatus() DEAKTIVIERT liefert und nicht INAKTIV (= nie aktiviert, bleibt in Listen sichtbar).
    passwordChangedAt: now,
    // Gesundheitsdaten (Atemschutz) werden vollständig entfernt.
    istAtemschutzgeraeteTraeger: false,
    atemschutzUntersuchungAm: null,
    atemschutzGueltigBis: null,
    atemschutzFinnentestAm: null,
    atemschutzTauglichkeitsart: null,
    atemschutzFinnentestTauglichkeitsart: null,
    // Sonderrechte entziehen, Zuordnungen lösen.
    isBezirksAdmin: false,
    isBezirksDrohnenAdmin: false,
    mcpAccess: 'NONE' as const,
    dienstgradId: null,
    secondaryOrganizationId: null,
    secondaryDienstgradId: null,
    ausgeblendeteSondergruppenIds: [] as string[],
  };
}

export type DeletionCheck = { allowed: true } | { allowed: false; reason: string };

/** Der letzte aktive Bezirksadmin darf sich nicht löschen, sonst gäbe es niemanden mehr, der die App verwaltet. */
export function checkAccountDeletionAllowed(input: {
  isBezirksAdmin: boolean;
  otherActiveBezirksAdmins: number;
}): DeletionCheck {
  if (input.isBezirksAdmin && input.otherActiveBezirksAdmins === 0) {
    return {
      allowed: false,
      reason:
        'Du bist der einzige aktive Bezirksadmin. Bitte übertrage zuerst die Bezirksadmin-Rolle an eine andere Person, danach kannst du dein Konto löschen.',
    };
  }
  return { allowed: true };
}
