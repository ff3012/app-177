import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/session';
import { prisma } from '@/lib/db/prisma';
import { canAccessHeimatfeuerwehrAdmin, isBezirksAdmin } from '@/lib/auth/permissions';
import { getAdminNavItems } from '@/lib/admin/nav-items';
import { getReachableScopes } from '@/lib/admin/scope';
import { GeltungsbereichSelector } from '@/components/admin/geltungsbereich-selector';
import { cancelVehicleBooking } from '@/app/(app)/meine-feuerwehr/actions';
import { NOT_DEACTIVATED_WHERE } from '@/lib/auth/user-status';
import {
  getExpiryStatus,
  getFinnentestExpiryDate,
  type AtemschutzExpiryStatus,
} from '@/lib/heimatfeuerwehr/atemschutz-status';
import { getTauglichkeitAmpel, type TauglichkeitAmpel } from '@/lib/heimatfeuerwehr/atemschutz-tauglichkeit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AdminMobileTabs } from '@/components/admin/admin-mobile-tabs';
import { OrgSelect } from './org-select';
import { VehicleFormDialog } from './vehicle-form-dialog';
import { VehicleRowActions } from './vehicle-row-actions';
import { AtemschutzEditDialog } from './atemschutz-edit-dialog';
import { AtemschutzSachbearbeiterForm } from './atemschutz-sachbearbeiter-form';
import { IcsImportForm } from './ics-import-form';
import { GoogleCalendarConfigForm } from './google-calendar-config-form';
import { WappenUploadForm } from './wappen-upload-form';
import { FunktionenCard } from './funktionen-card';
import { FahrzeugReservierungEmailForm } from './fahrzeug-reservierung-email-form';
import { PhotoUploadNotificationEmailsForm } from './photo-upload-notification-emails-form';
import { ReportTypeRow } from './report-type-row';
import { ReportKioskCard } from './report-kiosk-card';
import { ReportKioskDeviceNameForm } from './report-kiosk-device-name-form';
import { createReportKioskLink, disableReportKioskLink } from './report-kiosk-actions';
import { ReportDeleteButton } from './report-delete-button';
import { ACTIVE_REPORT_TYPES, REPORT_TYPE_LABEL } from '@/lib/heimatfeuerwehr/report-constants';
import { getReportTypeSettings } from '@/lib/heimatfeuerwehr/report-type-settings';
import { NOTIFICATION_FORMS, NOTIFICATION_FORM_LABEL } from '@/lib/heimatfeuerwehr/notification-form-constants';
import { getNotificationFormSettings } from '@/lib/heimatfeuerwehr/notification-form-settings';
import { NotificationFormRow } from './notification-form-row';
import { DrinkProductsForm } from './drink-products-form';
import { reportPdfFileName } from '@/lib/heimatfeuerwehr/report-pdf';
import { listDashboardTokens } from '@/lib/dashboard/token';
import { generateQrCodeDataUri } from '@/lib/dashboard/qr-code';
import { CopyLinkButton } from '@/components/ui/copy-link-button';
import { createDashboardToken, setTokenExpiry, revokeToken, setFacebookConfig } from './dashboard-token-actions';
import { DashboardTokenExpiryForm } from './dashboard-token-expiry-form';
import { DashboardFacebookConfigForm } from './dashboard-facebook-config-form';
import { MonthlyDutiesForm } from './monthly-duties-form';
import { BulletinBoardEditor } from './bulletin-board-editor';
import { getMonthlyDutiesForAdmin } from '@/lib/dashboard/module-store';

function toDateInputValue(date: Date | null): string {
  return date ? date.toISOString().slice(0, 10) : '';
}

/** Reuses the exact same env var / trailing-slash-stripping pattern as baseUrl() in
 * src/lib/email/templates.ts, rather than introducing a new NEXT_PUBLIC_APP_URL. */
function buildDashboardLink(token: string): string {
  const baseUrl = process.env.AUTH_URL?.replace(/\/$/, '') ?? '';
  return `${baseUrl}/dashboard/${token}`;
}

function buildReportKioskLink(token: string): string {
  const baseUrl = process.env.AUTH_URL?.replace(/\/$/, '') ?? '';
  return `${baseUrl}/berichte-schnell/${token}`;
}

function formatBookingRange(startsAt: Date, endsAt: Date): string {
  const day = startsAt.toLocaleDateString('de-AT');
  const start = startsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  const end = endsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${start}–${end}`;
}

const RESERVIERUNG_STATUS_LABEL: Record<string, string> = {
  OFFEN: 'Offen',
  GENEHMIGT: 'Genehmigt',
  ABGELEHNT: 'Abgelehnt',
};

const RESERVIERUNG_STATUS_CLASS: Record<string, string> = {
  OFFEN: 'border-transparent bg-warning-subtle text-warning-text',
  GENEHMIGT: 'border-transparent bg-success-subtle text-success-text',
  ABGELEHNT: 'border-transparent bg-danger-subtle text-danger',
};

function ReservierungStatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={RESERVIERUNG_STATUS_CLASS[status] ?? 'border-transparent bg-surface-sunken text-ink-faint'}>
      {RESERVIERUNG_STATUS_LABEL[status] ?? status}
    </Badge>
  );
}

const EXPIRY_BADGE_LABEL: Record<AtemschutzExpiryStatus, string> = {
  aktiv: 'Aktiv',
  laeuft_bald_ab: 'Läuft bald ab',
  abgelaufen: 'Abgelaufen',
  keine_angabe: '–',
};

const EXPIRY_BADGE_CLASS: Record<AtemschutzExpiryStatus, string> = {
  aktiv: 'border-transparent bg-success-subtle text-success-text',
  laeuft_bald_ab: 'border-transparent bg-warning-subtle text-warning-text',
  abgelaufen: 'border-transparent bg-danger-subtle text-danger',
  keine_angabe: 'border-transparent bg-surface-sunken text-ink-faint',
};

function ExpiryBadge({ status }: { status: AtemschutzExpiryStatus }) {
  return (
    <Badge variant="outline" className={EXPIRY_BADGE_CLASS[status]}>
      {EXPIRY_BADGE_LABEL[status]}
    </Badge>
  );
}

const TAUGLICHKEIT_BADGE_LABEL: Record<TauglichkeitAmpel, string> = {
  tauglich: 'Tauglich',
  untauglich: 'Untauglich',
  unbekannt: '–',
};

const TAUGLICHKEIT_BADGE_CLASS: Record<TauglichkeitAmpel, string> = {
  tauglich: 'border-transparent bg-success-subtle text-success-text',
  untauglich: 'border-transparent bg-danger-subtle text-danger',
  unbekannt: 'border-transparent bg-surface-sunken text-ink-faint',
};

/** Ampel + Rohtext daneben - der Text bleibt immer sichtbar, die Ampel ist nur eine Vereinfachung
 * (siehe lib/heimatfeuerwehr/atemschutz-tauglichkeit.ts). */
function TauglichkeitBadge({ text }: { text: string | null }) {
  const ampel = getTauglichkeitAmpel(text);
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge variant="outline" className={TAUGLICHKEIT_BADGE_CLASS[ampel]}>
        {TAUGLICHKEIT_BADGE_LABEL[ampel]}
      </Badge>
      {text && <span className="text-xs text-ink-faint">{text}</span>}
    </span>
  );
}

// Admin-Gate läuft in admin/layout.tsx (isSiteAdmin ODER canAccessHeimatfeuerwehrAdmin) - diese
// Seite prüft zusätzlich, ob für die AUSGEWÄHLTE Organisation tatsächlich Rechte bestehen, siehe
// CLAUDE.md "Sicherheits-Härtung".
export default async function HeimatfeuerwehrVerwaltungPage({
  searchParams,
}: {
  searchParams: Promise<{ org?: string }>;
}) {
  const user = await requireUser();
  const reachableScopes = await getReachableScopes(user);
  if (!canAccessHeimatfeuerwehrAdmin(user)) {
    notFound();
  }

  const { org } = await searchParams;

  // Nur id/name - diese Liste dient ausschließlich dem OrgSelect-Dropdown und wird für JEDE
  // Feuerwehr geladen (nicht nur die aktuell ausgewählte), daher NIE mit select-less findMany
  // fetchen - sonst landen z. B. facebookPageAccessToken-Werte fremder Feuerwehren im RSC-Payload
  // dieser Seite (siehe CLAUDE.md "Dashboard Feuerwehrhaus" Sicherheits-Fix).
  const allowedOrgs = isBezirksAdmin(user)
    ? await prisma.organization.findMany({
        where: { type: 'FEUERWEHR' },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, parent: { select: { shortName: true, name: true } } },
      })
    : await prisma.organization.findMany({
        where: { id: { in: user.feuerwehrAdminOrgIds } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, parent: { select: { shortName: true, name: true } } },
      });

  if (allowedOrgs.length === 0) {
    notFound();
  }

  const selectedOrgId = org && allowedOrgs.some((o) => o.id === org) ? org : allowedOrgs[0].id;

  const [vehicles, members, allBookings, dashboardTokens, selectedOrgFull] = await Promise.all([
    prisma.vehicle.findMany({
      where: { organizationId: selectedOrgId },
      orderBy: { taktischeBezeichnung: 'asc' },
    }),
    // Wer ÜBERHAUPT Atemschutzgeräteträger ist, wird seit der Aufteilung Benutzerverwaltung/
    // Heimatfeuerwehr in der Benutzerverwaltung gepflegt (UserFormSheet) - diese Seite verwaltet
    // nur noch die Untersuchungs-/Finnentest-Details und zeigt daher ausschließlich bereits als
    // Träger markierte Mitglieder (istAtemschutzgeraeteTraeger: true im where). NOT_DEACTIVATED_WHERE
    // statt eines reinen isActive:true schließt noch nie aktivierte Benutzer bewusst ein, damit ihre
    // Untersuchung/Finnentest gleich erfasst werden kann - nur bewusst deaktivierte Benutzer werden
    // ausgeblendet (siehe lib/auth/user-status.ts).
    prisma.user.findMany({
      where: { homeOrganizationId: selectedOrgId, ...NOT_DEACTIVATED_WHERE, istAtemschutzgeraeteTraeger: true },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        atemschutzUntersuchungAm: true,
        atemschutzGueltigBis: true,
        atemschutzFinnentestAm: true,
        atemschutzTauglichkeitsart: true,
        atemschutzFinnentestTauglichkeitsart: true,
      },
    }),
    prisma.vehicleBooking.findMany({
      where: { vehicle: { organizationId: selectedOrgId } },
      orderBy: { startsAt: 'desc' },
      include: {
        vehicle: { select: { taktischeBezeichnung: true } },
        user: { select: { firstName: true, lastName: true } },
      },
    }),
    listDashboardTokens(selectedOrgId),
    // Nur für die AUSGEWÄHLTE Organisation geladen (nie über allowedOrgs), damit
    // facebookPageAccessToken niemals für eine andere Feuerwehr ins RSC-Payload gelangt.
    prisma.organization.findUnique({
      where: { id: selectedOrgId },
      select: {
        atemschutzSachbearbeiterEmail: true,
        facebookPageId: true,
        facebookPageAccessToken: true,
        facebookLastFetchAt: true,
        facebookLastFetchError: true,
        featureAtemschutz: true,
        featureFacebook: true,
        featuresUpdatedAt: true,
        featuresUpdatedByName: true,
        featureBulletinBoard: true,
        featureMonthlyDuties: true,
        bulletinBoard: true,
        bulletinUpdatedAt: true,
        bulletinUpdatedByName: true,
        icsImportUrl: true,
        icsImportLastSyncAt: true,
        icsImportLastSyncError: true,
        wappenImageMimeType: true,
        fahrzeugReservierungEmails: true,
        photoUploadNotificationEmails: true,
        reportKioskToken: true,
        reportKioskDeviceName: true,
        type: true,
        isActive: true,
        googleCalendarServiceAccountJson: true,
        googleCalendarId: true,
        googleCalendarLastSyncAt: true,
        googleCalendarLastSyncError: true,
      },
    }),
  ]);
  if (!selectedOrgFull) {
    notFound();
  }
  const reportTypeSettings = await getReportTypeSettings(selectedOrgId);
  const notificationFormSettings = await getNotificationFormSettings(selectedOrgId);
  const monthlyDuties = selectedOrgFull.featureMonthlyDuties ? await getMonthlyDutiesForAdmin(selectedOrgId) : [];

  const bulletinUpdatedLabel =
    selectedOrgFull.bulletinUpdatedAt && selectedOrgFull.bulletinUpdatedByName
      ? `Zuletzt geändert ${selectedOrgFull.bulletinUpdatedAt.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Vienna' })} durch ${selectedOrgFull.bulletinUpdatedByName}`
      : null;

  // Eigene, von der Atemschutz-Query oben unabhängige Abfrage: ALLE (nicht nur Atemschutzgeräteträger-)
  // Mitglieder dieser einen Feuerwehr, geteilt von den beiden E-Mail-Chip-Picker-Karten unten
  // (Fahrzeug-Reservierungen und Foto-Upload-Benachrichtigung - beide brauchen exakt dieselbe Liste).
  // Bewusst auf homeOrganizationId: selectedOrgId beschränkt - das setzt die Anforderung "nur
  // Mitglieder aus der Heimatfeuerwehr" um, da jeder Picker seine Auswahlmöglichkeiten ausschließlich
  // aus diesem Array bezieht (siehe photo-upload-notification-emails-form.tsx /
  // fahrzeug-reservierung-email-form.tsx).
  const heimatfeuerwehrPickerMembers = await prisma.user.findMany({
    where: { homeOrganizationId: selectedOrgId, ...NOT_DEACTIVATED_WHERE },
    orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
    select: { id: true, firstName: true, lastName: true, email: true },
  });

  // Kein Entwurf-Konzept mehr - jeder existierende Bericht ist bereits abgegeben, kein status-Filter
  // mehr nötig.
  const recentReports = await prisma.report.findMany({
    where: { fireDepartmentId: selectedOrgId },
    orderBy: { submittedAt: 'desc' },
    take: 20,
    include: { filledBy: { select: { firstName: true, lastName: true } } },
  });

  const tokenQrCodeDataUris = await Promise.all(
    dashboardTokens.map((token) => generateQrCodeDataUri(buildDashboardLink(token.token))),
  );

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] font-bold text-ink">Heimatfeuerwehr</h1>

      <div className="md:hidden">
        <GeltungsbereichSelector reachable={reachableScopes} />
      </div>
      <AdminMobileTabs items={getAdminNavItems(user)} />

      {allowedOrgs.length > 1 && (
        <OrgSelect
          organizations={allowedOrgs.map((org) => ({
            id: org.id,
            name: org.name,
            abschnittName: org.parent?.shortName ?? org.parent?.name,
          }))}
          selectedId={selectedOrgId}
        />
      )}

      <FunktionenCard
        organizationId={selectedOrgId}
        featureAtemschutz={selectedOrgFull.featureAtemschutz}
        featureFacebook={selectedOrgFull.featureFacebook}
        featureBulletinBoard={selectedOrgFull.featureBulletinBoard}
        featureMonthlyDuties={selectedOrgFull.featureMonthlyDuties}
        membersErfasstCount={members.length}
        featuresUpdatedAt={selectedOrgFull.featuresUpdatedAt}
        featuresUpdatedByName={selectedOrgFull.featuresUpdatedByName}
        facebookPageId={selectedOrgFull.facebookPageId}
        hasFacebookToken={Boolean(selectedOrgFull.facebookPageId && selectedOrgFull.facebookPageAccessToken)}
        facebookLastFetchAt={selectedOrgFull.facebookLastFetchAt}
        facebookLastFetchError={selectedOrgFull.facebookLastFetchError}
        bulletinSlot={
          selectedOrgFull.featureBulletinBoard ? (
            <BulletinBoardEditor
              key={selectedOrgId}
              organizationId={selectedOrgId}
              initialDoc={selectedOrgFull.bulletinBoard}
              updatedLabel={bulletinUpdatedLabel}
            />
          ) : undefined
        }
        dutiesSlot={
          selectedOrgFull.featureMonthlyDuties ? (
            <MonthlyDutiesForm key={selectedOrgId} organizationId={selectedOrgId} months={monthlyDuties} />
          ) : undefined
        }
      />

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-1 text-[15px] font-semibold text-ink">Wappen (Startbildschirm)</h2>
        <p className="mb-3 text-xs text-ink-faint">
          Wird im mittleren Tab der mobilen Navigation gezeigt. Ohne Bild erscheint dort ein neutrales
          Ersatzsymbol statt eines fremden Wappens.
        </p>
        {/* key erzwingt einen Remount bei Feuerwehr-Wechsel - siehe die ausführliche Begründung bei
            FahrzeugReservierungEmailForm weiter unten (derselbe latente Bug betrifft jedes
            useState/defaultValue-basierte Formular auf dieser Seite ohne eigenen key). */}
        <WappenUploadForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          hasWappen={Boolean(selectedOrgFull.wappenImageMimeType)}
          wappenSrc={`/api/organization/${selectedOrgId}/wappen`}
        />
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-ink">Fuhrpark</h2>
          <div className="flex items-center gap-3">
            <a
              href={`/admin/heimatfeuerwehr/fuhrpark-export?org=${selectedOrgId}`}
              className="text-sm font-medium text-brand hover:underline"
            >
              Excel Export
            </a>
            <a
              href={`/admin/heimatfeuerwehr/fuhrpark-import?org=${selectedOrgId}`}
              className="text-sm font-medium text-brand hover:underline"
            >
              Excel Import
            </a>
            <VehicleFormDialog mode="create" organizationId={selectedOrgId} trigger={<Button size="sm">Neues Fahrzeug</Button>} />
          </div>
        </div>
        <Table>
          <TableHeader>
            <TableRow className="border-b-2 border-line-strong hover:bg-transparent">
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Taktische Bezeichnung
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Kennzeichen
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Marke
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">Typ</TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Status
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {vehicles.map((vehicle) => {
              return (
                <TableRow key={vehicle.id} className="border-line">
                  <TableCell className="font-medium text-ink">{vehicle.taktischeBezeichnung}</TableCell>
                  <TableCell className="text-ink-muted">{vehicle.kennzeichen}</TableCell>
                  <TableCell className="text-ink-muted">{vehicle.marke}</TableCell>
                  <TableCell className="text-ink-muted">{vehicle.typ}</TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        vehicle.isActive
                          ? 'border-transparent bg-success-subtle text-success-text'
                          : 'border-transparent bg-danger-subtle text-danger'
                      }
                    >
                      {vehicle.isActive ? 'Aktiv' : 'Deaktiviert'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <VehicleRowActions vehicle={vehicle} />
                  </TableCell>
                </TableRow>
              );
            })}
            {vehicles.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-ink-muted">
                  Noch keine Fahrzeuge angelegt.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {selectedOrgFull.featureAtemschutz && (
      <div className="rounded-lg bg-surface p-4 shadow-card">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-ink">Atemschutz</h2>
          <div className="flex items-center gap-3">
            <a
              href={`/admin/heimatfeuerwehr/atemschutz-import?org=${selectedOrgId}`}
              className="text-sm font-medium text-brand hover:underline"
            >
              Excel Import
            </a>
            <a
              href={`/admin/heimatfeuerwehr/atemschutz-export?org=${selectedOrgId}`}
              className="text-sm font-medium text-brand hover:underline"
            >
              Excel Export
            </a>
          </div>
        </div>
        <p className="mb-3 text-xs text-ink-faint">
          Zeigt nur Mitglieder, die in der Benutzerverwaltung als Atemschutzgeräteträger markiert sind.
          "Läuft bald ab" bedeutet: Untersuchung oder Leistungstest laufen innerhalb der nächsten 30 Tage ab.
          Der FDISK Export "Atemschutztauglichkeit - letzte Untersuchungen Mitglieder (Atemschutztauglichkeit,
          jährlicher Leistungstest)" kann als XLSX importiert werden, es werden nur Untersuchungen eingetragen
          wenn der Status Atemschutzgeräteträger bei einem Benutzer auf AKTIV ist.
        </p>
        <AtemschutzSachbearbeiterForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          initialEmail={selectedOrgFull.atemschutzSachbearbeiterEmail ?? ''}
        />
        <Table>
          <TableHeader>
            <TableRow className="border-b-2 border-line-strong hover:bg-transparent">
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">Name</TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Untersuchung
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Tauglichkeit
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Leistungstest
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => {
              const untersuchungStatus = getExpiryStatus(member.atemschutzGueltigBis);
              const finnentestStatus = getExpiryStatus(getFinnentestExpiryDate(member.atemschutzFinnentestAm));
              return (
                <TableRow key={member.id} className="border-line">
                  <TableCell className="font-medium text-ink">
                    {member.lastName} {member.firstName}
                  </TableCell>
                  <TableCell>
                    <ExpiryBadge status={untersuchungStatus} />
                  </TableCell>
                  <TableCell>
                    <TauglichkeitBadge text={member.atemschutzTauglichkeitsart} />
                  </TableCell>
                  <TableCell>
                    <span className="flex flex-wrap items-center gap-2">
                      <ExpiryBadge status={finnentestStatus} />
                      {member.atemschutzFinnentestTauglichkeitsart && (
                        <span className="text-xs text-ink-faint">{member.atemschutzFinnentestTauglichkeitsart}</span>
                      )}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <AtemschutzEditDialog
                      target={{
                        userId: member.id,
                        name: `${member.firstName} ${member.lastName}`,
                        atemschutzUntersuchungAm: toDateInputValue(member.atemschutzUntersuchungAm),
                        atemschutzGueltigBis: toDateInputValue(member.atemschutzGueltigBis),
                        atemschutzFinnentestAm: toDateInputValue(member.atemschutzFinnentestAm),
                        atemschutzTauglichkeitsart: member.atemschutzTauglichkeitsart ?? '',
                        atemschutzFinnentestTauglichkeitsart: member.atemschutzFinnentestTauglichkeitsart ?? '',
                      }}
                      trigger={
                        <button type="button" className="text-sm text-brand hover:underline">
                          Bearbeiten
                        </button>
                      }
                    />
                  </TableCell>
                </TableRow>
              );
            })}
            {members.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-ink-muted">
                  Keine Atemschutzgeräteträger in dieser Feuerwehr.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      )}

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-1 text-[15px] font-semibold text-ink">Fahrzeug-Reservierungen</h2>
        <p className="mb-3 text-xs text-ink-faint">
          Ist mindestens eine Freigabe-Adresse hinterlegt, starten neue Reservierungen als "Offen" und erscheinen erst
          nach Genehmigung im Kalender der Feuerwehr.
        </p>
        {/* key erzwingt einen Remount bei Feuerwehr-Wechsel (OrgSelect navigiert per router.push
            client-seitig) - sonst behält der Formular-eigene useState<string[]>(initialEmails) den
            Chip-Zustand der VORHERIGEN Feuerwehr bei, da useState-Initializer nur beim allerersten
            Mount gelesen werden (derselbe Bug wie bei DroneGroupEmailForm, siehe admin/drohnen/page.tsx). */}
        <FahrzeugReservierungEmailForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          initialEmails={selectedOrgFull.fahrzeugReservierungEmails}
          members={heimatfeuerwehrPickerMembers}
        />
        <Table>
          <TableHeader>
            <TableRow className="border-b-2 border-line-strong hover:bg-transparent">
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Fahrzeug
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Zeitraum
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Reserviert von
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Details
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Status
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {allBookings.map((booking) => {
              const past = booking.endsAt.getTime() < Date.now();
              const boundCancel = cancelVehicleBooking.bind(null, booking.id, `/admin/heimatfeuerwehr?org=${selectedOrgId}`);
              return (
                <TableRow key={booking.id} className="border-line">
                  <TableCell className="font-medium text-ink">{booking.vehicle.taktischeBezeichnung}</TableCell>
                  <TableCell className="text-ink-muted">{formatBookingRange(booking.startsAt, booking.endsAt)}</TableCell>
                  <TableCell className="text-ink-muted">
                    {booking.user.firstName} {booking.user.lastName}
                  </TableCell>
                  <TableCell className="max-w-[240px] whitespace-pre-wrap text-ink-muted">
                    {booking.details || <span className="text-ink-faint">–</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-1.5">
                        <ReservierungStatusBadge status={booking.status} />
                        {booking.status === 'GENEHMIGT' && past && (
                          <span className="text-xs text-ink-faint">Vergangen</span>
                        )}
                      </div>
                      {booking.status === 'ABGELEHNT' && booking.rejectionReason && (
                        <span className="text-xs text-ink-faint">Grund: {booking.rejectionReason}</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <form action={boundCancel}>
                      <button type="submit" className="text-sm text-danger hover:underline">
                        Löschen
                      </button>
                    </form>
                  </TableCell>
                </TableRow>
              );
            })}
            {allBookings.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-ink-muted">
                  Keine Fahrzeug-Reservierungen für diese Feuerwehr.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-1 text-[15px] font-semibold text-ink">Foto Upload Benachrichtigung</h2>
        <p className="mb-3 text-xs text-ink-faint">
          Diese Adressen werden benachrichtigt, sobald ein neuer Foto-Upload-Ordner für diese Feuerwehr angelegt wird.
        </p>
        {/* key erzwingt einen Remount bei Feuerwehr-Wechsel - derselbe Grund wie bei
            FahrzeugReservierungEmailForm oben. */}
        <PhotoUploadNotificationEmailsForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          initialEmails={selectedOrgFull.photoUploadNotificationEmails}
          members={heimatfeuerwehrPickerMembers}
        />
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-1 text-[15px] font-semibold text-ink">Berichte</h2>
        <p className="mb-3 text-xs text-ink-faint">
          Je Berichtsart ein Schalter (gilt in der App und am iPad) und die Empfänger, die den Bericht per E-Mail mit PDF
          erhalten. Der Einsatzbericht ist noch nicht verfügbar. Getränkeautomat und Schadensmeldung stellen Sie unten im
          Abschnitt „Meldungen“ ein.
        </p>
        {selectedOrgFull.type === 'FEUERWEHR' ? (
          <div className="flex flex-col gap-3">
            {ACTIVE_REPORT_TYPES.map((type) => (
              <ReportTypeRow
                key={`${selectedOrgId}-${type}`}
                organizationId={selectedOrgId}
                type={type}
                title={REPORT_TYPE_LABEL[type]}
                enabled={reportTypeSettings[type].enabled}
                recipients={reportTypeSettings[type].recipients}
                members={heimatfeuerwehrPickerMembers}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-ink-faint">Nur für Feuerwehren verfügbar.</p>
        )}
        {selectedOrgFull.type === 'FEUERWEHR' && (
          <>
            <h3 className="mb-1 mt-5 text-[15px] font-semibold text-ink">Meldungen</h3>
            <p className="mb-3 text-xs text-ink-faint">
              Getränkeautomat und Schadensmeldung gehen als E-Mail an die Empfänger. Eine Meldung ist nur verfügbar, wenn sie
              eingeschaltet ist und mindestens einen Empfänger hat. Es wird nichts gespeichert.
            </p>
            <div className="flex flex-col gap-3">
              {NOTIFICATION_FORMS.map((form) => (
                <NotificationFormRow
                  key={`${selectedOrgId}-${form}`}
                  organizationId={selectedOrgId}
                  form={form}
                  title={NOTIFICATION_FORM_LABEL[form]}
                  enabled={notificationFormSettings[form].enabled}
                  recipients={notificationFormSettings[form].recipients}
                  members={heimatfeuerwehrPickerMembers}
                >
                  {form === 'DRINKS' && (
                    <DrinkProductsForm
                      key={`${selectedOrgId}-products`}
                      organizationId={selectedOrgId}
                      initialProducts={notificationFormSettings.DRINKS.products}
                    />
                  )}
                </NotificationFormRow>
              ))}
            </div>
          </>
        )}
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Nr.</TableHead>
              <TableHead>Art</TableHead>
              <TableHead>Ausgefüllt von</TableHead>
              <TableHead>Abgegeben am</TableHead>
              <TableHead>E-Mail</TableHead>
              <TableHead>PDF</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {recentReports.map((report) => {
              const pdfFileName = reportPdfFileName(report.number, report.submittedAt);
              return (
                <TableRow key={report.id}>
                  <TableCell>{report.number}/{report.year}</TableCell>
                  <TableCell>{REPORT_TYPE_LABEL[report.type]}</TableCell>
                  <TableCell>{report.filledBy.lastName} {report.filledBy.firstName}</TableCell>
                  <TableCell>{report.submittedAt?.toLocaleString('de-AT')}</TableCell>
                  <TableCell>{report.emailSentAt ? 'Gesendet' : report.emailError ? 'Fehlgeschlagen' : '–'}</TableCell>
                  <TableCell>
                    <a href={`/admin/heimatfeuerwehr/berichte/${report.id}/pdf`} className="text-brand hover:underline">
                      {pdfFileName}
                    </a>
                  </TableCell>
                  <TableCell className="text-right">
                    <ReportDeleteButton
                      reportId={report.id}
                      reportLabel={`${REPORT_TYPE_LABEL[report.type]} Nr. ${report.number}/${report.year}`}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
            {recentReports.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center text-ink-muted">
                  Noch keine abgegebenen Berichte für diese Feuerwehr.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-1 text-[15px] font-semibold text-ink">Berichte-Schnellerfassung (iPad)</h2>
        <p className="mb-3 text-xs text-ink-faint">
          Geheimer Link für ein gemeinsames iPad im Feuerwehrhaus: Mitglieder wählen ihren Namen und erfassen Berichte ohne
          Anmeldung. Wer den Link kennt, kann Berichte unter dem Namen jedes Mitglieds dieser Feuerwehr anlegen. Den Link
          deshalb nur auf dem Gerät hinterlegen.
        </p>
        {selectedOrgFull.type === 'FEUERWEHR' && selectedOrgFull.isActive ? (
          <>
            <ReportKioskCard
              key={selectedOrgId}
              link={selectedOrgFull.reportKioskToken ? buildReportKioskLink(selectedOrgFull.reportKioskToken) : null}
              createAction={createReportKioskLink.bind(null, selectedOrgId)}
              disableAction={disableReportKioskLink.bind(null, selectedOrgId)}
            />
            <div className="mt-3">
              <ReportKioskDeviceNameForm key={selectedOrgId} organizationId={selectedOrgId} initialName={selectedOrgFull.reportKioskDeviceName} />
            </div>
          </>
        ) : (
          <p className="text-sm text-ink-faint">Nur für aktive Feuerwehren verfügbar.</p>
        )}
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-3 text-[15px] font-semibold text-ink">Kalender-Import (ICS)</h2>
        <IcsImportForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          initialUrl={selectedOrgFull.icsImportUrl ?? ''}
          initialLastSyncAt={selectedOrgFull.icsImportLastSyncAt?.toISOString() ?? null}
          initialLastSyncError={selectedOrgFull.icsImportLastSyncError ?? null}
        />
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-1 text-[15px] font-semibold text-ink">Google Kalender (Rückschreiben)</h2>
        <p className="mb-3 text-xs text-ink-faint">
          Gegenrichtung zum ICS-Import: Termine dieser Feuerwehr (nicht aus einem Import stammend) werden
          sofort beim Anlegen/Ändern/Löschen automatisch in den unten angegebenen Google Kalender
          übertragen - kein Cron-Job nötig.
        </p>
        <GoogleCalendarConfigForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          initialCalendarId={selectedOrgFull.googleCalendarId ?? ''}
          hasCredentials={Boolean(selectedOrgFull.googleCalendarServiceAccountJson)}
          lastSyncAt={selectedOrgFull.googleCalendarLastSyncAt?.toISOString() ?? null}
          lastSyncError={selectedOrgFull.googleCalendarLastSyncError ?? null}
        />
      </div>

      <div className="rounded-lg bg-surface p-4 shadow-card">
        <h2 className="mb-3 text-[15px] font-semibold text-ink">Dashboard Feuerwehrhaus</h2>
        <p className="mb-3 text-sm text-ink-muted">
          Öffentlicher, token-geschützter Kiosk-Screen für einen PC im Feuerwehrhaus - zeigt kommende
          Termine, ausgeborgte Fahrzeuge, die WASTL-Lagekarte und den Facebook-Feed. Kein Login nötig, wer
          den Link/QR-Code kennt, kann ausschließlich diese Ansicht lesen (keine Zu-/Absagen, keine
          Atemschutzdaten) - die vollen Namen der Fahrzeug-Ausborger werden dabei jedoch angezeigt. Ein
          widerrufener Link ist sofort ungültig.
        </p>

        <DashboardFacebookConfigForm
          key={selectedOrgId}
          organizationId={selectedOrgId}
          initialPageId={selectedOrgFull.facebookPageId ?? ''}
          hasAccessToken={Boolean(selectedOrgFull.facebookPageAccessToken)}
          lastFetchAt={selectedOrgFull.facebookLastFetchAt?.toISOString() ?? null}
          lastFetchError={selectedOrgFull.facebookLastFetchError ?? null}
        />

        <Table>
          <TableHeader>
            <TableRow className="border-b-2 border-line-strong hover:bg-transparent">
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Erstellt am
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Ablaufdatum
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Zuletzt verwendet
              </TableHead>
              <TableHead className="text-[11px] font-semibold uppercase tracking-[.08em] text-ink-muted">
                Status
              </TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {dashboardTokens.map((token, index) => {
              const boundRevoke = revokeToken.bind(null, token.id, selectedOrgId);
              const link = buildDashboardLink(token.token);
              const tokenQrCodeDataUri = tokenQrCodeDataUris[index];
              return (
                <TableRow key={token.id} className="border-line">
                  <TableCell className="text-ink-muted">{token.createdAt.toLocaleDateString('de-AT')}</TableCell>
                  <TableCell>
                    {token.revokedAt ? (
                      <span className="text-ink-faint">–</span>
                    ) : (
                      <DashboardTokenExpiryForm
                        tokenId={token.id}
                        organizationId={selectedOrgId}
                        initialExpiresAt={toDateInputValue(token.expiresAt)}
                      />
                    )}
                  </TableCell>
                  <TableCell className="text-ink-muted">
                    {token.lastUsedAt ? token.lastUsedAt.toLocaleString('de-AT') : 'noch nie'}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        token.revokedAt
                          ? 'border-transparent bg-surface-sunken text-ink-faint'
                          : token.expiresAt && token.expiresAt.getTime() < Date.now()
                            ? 'border-transparent bg-danger-subtle text-danger'
                            : 'border-transparent bg-success-subtle text-success-text'
                      }
                    >
                      {token.revokedAt ? 'Widerrufen' : token.expiresAt && token.expiresAt.getTime() < Date.now() ? 'Abgelaufen' : 'Aktiv'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {!token.revokedAt && (
                      <div className="flex items-center justify-end gap-3">
                        <details>
                          <summary className="inline-block cursor-pointer text-sm text-brand hover:underline">QR anzeigen</summary>
                          <div className="mt-2 flex items-start gap-2">
                            <img src={tokenQrCodeDataUri} alt={`QR-Code für ${link}`} className="h-24 w-24" />
                            <div className="flex flex-col gap-1">
                              <p className="max-w-xs break-all rounded-md border border-line bg-surface-sunken px-2 py-1 text-xs text-ink">
                                {link}
                              </p>
                              <CopyLinkButton text={link} />
                            </div>
                          </div>
                        </details>
                        <form action={boundRevoke}>
                          <button type="submit" className="text-sm text-danger hover:underline">
                            Widerrufen
                          </button>
                        </form>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {dashboardTokens.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-ink-muted">
                  Noch kein Dashboard-Link erzeugt.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>

        <form action={createDashboardToken.bind(null, selectedOrgId)} className="mt-3">
          <button type="submit" className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover">
            Neuen Link erzeugen
          </button>
        </form>
      </div>
    </div>
  );
}
