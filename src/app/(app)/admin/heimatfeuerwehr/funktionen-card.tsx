import type { ReactNode } from 'react';
import { FeatureToggleRow } from './feature-toggle-row';

interface FunktionenCardProps {
  organizationId: string;
  featureAtemschutz: boolean;
  featureFacebook: boolean;
  featureBulletinBoard: boolean;
  featureMonthlyDuties: boolean;
  /** Bearbeitungsbereich direkt unter der Zeile; wird nur gerendert, wenn das Modul an ist. */
  bulletinSlot?: ReactNode;
  dutiesSlot?: ReactNode;
  membersErfasstCount: number;
  featuresUpdatedAt: Date | null;
  featuresUpdatedByName: string | null;
  facebookPageId: string | null;
  hasFacebookToken: boolean;
  facebookLastFetchAt: Date | null;
  facebookLastFetchError: string | null;
}

function formatUpdatedMeta(updatedAt: Date | null, updatedByName: string | null): string | undefined {
  if (!updatedAt || !updatedByName) return undefined;
  return `zuletzt geändert ${updatedAt.toLocaleDateString('de-AT')} durch ${updatedByName}`;
}

export function FunktionenCard({
  organizationId,
  featureAtemschutz,
  featureFacebook,
  featureBulletinBoard,
  featureMonthlyDuties,
  bulletinSlot,
  dutiesSlot,
  membersErfasstCount,
  featuresUpdatedAt,
  featuresUpdatedByName,
  facebookPageId,
  hasFacebookToken,
  facebookLastFetchAt,
  facebookLastFetchError,
}: FunktionenCardProps) {
  const updatedMeta = formatUpdatedMeta(featuresUpdatedAt, featuresUpdatedByName);
  const atemschutzMeta = [`${membersErfasstCount} Mitglieder erfasst`, updatedMeta].filter(Boolean).join(' · ');

  const facebookMeta =
    featureFacebook && hasFacebookToken
      ? [
          `Verbunden mit facebook.com/${facebookPageId}`,
          facebookLastFetchError
            ? `Fehler beim letzten Abruf: ${facebookLastFetchError}`
            : facebookLastFetchAt
              ? `zuletzt abgerufen ${facebookLastFetchAt.toLocaleString('de-AT', { hour: '2-digit', minute: '2-digit' })}`
              : undefined,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;

  return (
    <div className="rounded-lg bg-surface shadow-card">
      <div className="px-6 py-5">
        <h2 className="mb-1 text-[17px] font-semibold text-ink">Funktionen</h2>
        <p className="text-sm text-ink-faint">
          Bestimmt, was die Mitglieder dieser Feuerwehr sehen. Abgeschaltete Module werden ausgeblendet -
          bereits erfasste Daten bleiben vollständig erhalten und erscheinen wieder, sobald das Modul
          aktiviert wird.
        </p>
      </div>

      <FeatureToggleRow
        organizationId={organizationId}
        feature="ATEMSCHUTZ"
        title="Modul Atemschutzgeräteträger"
        description="Zeigt Untersuchung und Leistungstest unter „Meine Feuerwehr“ und aktiviert die Atemschutz-Liste in dieser Verwaltung."
        enabled={featureAtemschutz}
        meta={atemschutzMeta}
        confirmTitle="Modul Atemschutzgeräteträger abschalten?"
        confirmDescription={`Alle Mitglieder dieser Feuerwehr sehen den Atemschutz-Bereich unter „Meine Feuerwehr“ nicht mehr. Die ${membersErfasstCount} erfassten Atemschutzgeräteträger behalten ihre Daten - die Atemschutz-Liste verschwindet auch aus dieser Verwaltung.`}
        confirmNote="Alle erfassten Untersuchungen und Leistungstests bleiben gespeichert und erscheinen unverändert, sobald das Modul wieder aktiviert wird."
      />

      <FeatureToggleRow
        organizationId={organizationId}
        feature="FACEBOOK"
        title="Facebook-Integration Dashboard"
        description="Blendet die letzten Beiträge der Facebook-Seite auf dem Dashboard im Feuerwehrhaus ein."
        enabled={featureFacebook}
        disabled={!hasFacebookToken && !featureFacebook}
        meta={facebookMeta}
        disabledHint="Kein Zugangstoken hinterlegt. Zum Aktivieren wird ein Facebook-Seitentoken benötigt."
        confirmTitle="Facebook-Integration abschalten?"
        confirmDescription="Das Facebook-Widget verschwindet vom Dashboard im Feuerwehrhaus. Zugangsdaten bleiben gespeichert."
        confirmNote="Der Zugriffstoken bleibt hinterlegt und muss beim Wiedereinschalten nicht neu eingegeben werden."
      />

      <FeatureToggleRow
        organizationId={organizationId}
        feature="BULLETIN_BOARD"
        title="Schwarzes Brett Dashboard"
        description="Blendet einen kurzen Text (max. 600 Zeichen) für die Mannschaft auf dem Dashboard im Feuerwehrhaus ein."
        enabled={featureBulletinBoard}
        meta={updatedMeta}
        confirmTitle="Schwarzes Brett abschalten?"
        confirmDescription="Das Schwarze Brett verschwindet vom Dashboard im Feuerwehrhaus. Der Text bleibt gespeichert."
        confirmNote="Der Text bleibt erhalten und erscheint unverändert, sobald das Modul wieder aktiviert wird."
      />
      {featureBulletinBoard && bulletinSlot && <div className="px-6 pb-5">{bulletinSlot}</div>}

      <FeatureToggleRow
        organizationId={organizationId}
        feature="MONTHLY_DUTIES"
        title="Diensteinteilung Dashboard"
        description="Zeigt auf dem Dashboard, wer im laufenden Monat für Fahrzeugreinigung und Kameradschaftsabend verantwortlich ist."
        enabled={featureMonthlyDuties}
        meta={updatedMeta}
        confirmTitle="Diensteinteilung abschalten?"
        confirmDescription="Die Diensteinteilung verschwindet vom Dashboard im Feuerwehrhaus. Die Monatseinträge bleiben gespeichert."
        confirmNote="Alle Monatseinträge bleiben erhalten und erscheinen unverändert, sobald das Modul wieder aktiviert wird."
      />
      {featureMonthlyDuties && dutiesSlot && <div className="px-6 pb-5">{dutiesSlot}</div>}
    </div>
  );
}
