'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import sharp from 'sharp';
import { prisma } from '@/lib/db/prisma';
import { requireUser } from '@/lib/auth/session';
import { assertPermission, canManageHeimatfeuerwehrFor } from '@/lib/auth/permissions';
import { vehicleSchema, parseVehicleFormData } from '@/lib/validation/vehicle.schema';
import { atemschutzSchema, parseAtemschutzFormData } from '@/lib/validation/atemschutz.schema';
import { syncIcsCalendarForOrganization } from '@/lib/calendar/ics-import';
import { verifyServiceAccountCredentials } from '@/lib/calendar/google-calendar-push';
import { getOrganizationFeatures, setOrganizationFeatureAs, type OrganizationFeatureKey } from '@/lib/heimatfeuerwehr/features';
import { ALLOWED_WAPPEN_MIME_TYPES } from '@/lib/organizations/wappen';
import { reportPdfStorageKey } from '@/lib/heimatfeuerwehr/report-pdf';
import { deleteReportPdf } from '@/lib/storage/report-pdf-s3';
import { isActiveReportType, saveReportTypeEnabled, saveReportTypeRecipients } from '@/lib/heimatfeuerwehr/report-type-settings';
import { isNotificationForm, parseDrinkProducts } from '@/lib/heimatfeuerwehr/notification-form-constants';
import {
  saveDrinkProducts,
  saveNotificationFormEnabled,
  saveNotificationFormRecipients,
} from '@/lib/heimatfeuerwehr/notification-form-settings';
import { saveBulletinBoardAs, saveMonthlyDutyAs } from '@/lib/dashboard/module-store';

export interface VehicleFormState {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

export async function createVehicle(
  organizationId: string,
  _prevState: VehicleFormState,
  formData: FormData,
): Promise<VehicleFormState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const parsed = vehicleSchema.safeParse(parseVehicleFormData(formData));
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const data = parsed.data;

  const existing = await prisma.vehicle.findUnique({ where: { kennzeichen: data.kennzeichen } });
  if (existing) {
    return { fieldErrors: { kennzeichen: ['Ein Fahrzeug mit diesem Kennzeichen existiert bereits.'] } };
  }

  // sortOrder = Anlage-Reihenfolge innerhalb der Feuerwehr, exakt dasselbe Muster wie Drone.sortOrder
  // (admin/drohnen/actions.ts) - keine eigene Reihenfolge-UI, treibt aber die Fahrzeug-Auswahlseite
  // (meine-feuerwehr/reservieren), die sonst rein alphabetisch sortieren würde.
  const count = await prisma.vehicle.count({ where: { organizationId } });
  await prisma.vehicle.create({ data: { ...data, organizationId, sortOrder: count } });
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export async function updateVehicle(
  vehicleId: string,
  _prevState: VehicleFormState,
  formData: FormData,
): Promise<VehicleFormState> {
  const user = await requireUser();

  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) {
    return { error: 'Fahrzeug wurde nicht gefunden.' };
  }
  assertPermission(canManageHeimatfeuerwehrFor(user, vehicle.organizationId));

  const parsed = vehicleSchema.safeParse(parseVehicleFormData(formData));
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const data = parsed.data;

  const existing = await prisma.vehicle.findUnique({ where: { kennzeichen: data.kennzeichen } });
  if (existing && existing.id !== vehicleId) {
    return { fieldErrors: { kennzeichen: ['Ein Fahrzeug mit diesem Kennzeichen existiert bereits.'] } };
  }

  await prisma.vehicle.update({ where: { id: vehicleId }, data });
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export async function toggleVehicleActive(vehicleId: string): Promise<void> {
  const user = await requireUser();

  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) return;
  assertPermission(canManageHeimatfeuerwehrFor(user, vehicle.organizationId));

  await prisma.vehicle.update({ where: { id: vehicleId }, data: { isActive: !vehicle.isActive } });
  revalidatePath('/admin/heimatfeuerwehr');
}

export interface DeleteVehicleState {
  error?: string;
}

/** Blockiert bei jeder vorhandenen Buchung (auch vergangenen), um die Buchungshistorie/
 * Auslastungsübersicht (fahrzeug/[vehicleId]/page.tsx) zu schützen - ein proaktiver Zähl-Check
 * statt einen FK-Constraint-Fehler aufzufangen, da Vehicle→VehicleBooking eine simple
 * 1:n-Beziehung ist und das eine garantiert freundliche Meldung liefert. Ein Fahrzeug mit
 * Buchungen kann stattdessen nur deaktiviert werden. */
export async function deleteVehicle(vehicleId: string): Promise<DeleteVehicleState> {
  const user = await requireUser();

  const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
  if (!vehicle) {
    return {};
  }
  assertPermission(canManageHeimatfeuerwehrFor(user, vehicle.organizationId));

  const [bookingCount, reportCount] = await Promise.all([
    prisma.vehicleBooking.count({ where: { vehicleId } }),
    prisma.reportVehicle.count({ where: { vehicleId } }),
  ]);
  if (bookingCount > 0) {
    return {
      error: `Dieses Fahrzeug hat ${bookingCount} Buchung${bookingCount === 1 ? '' : 'en'} und kann nicht gelöscht werden - stattdessen deaktivieren.`,
    };
  }
  // ReportVehicle->Vehicle ist onDelete: RESTRICT (siehe schema.prisma) - ein Löschen würde ohnehin mit
  // einem FK-Fehler abbrechen, bevor es einen bereits abgegebenen, unveränderlichen Bericht beschädigen
  // könnte. Trotzdem proaktiv geprüft, genau wie bei Buchungen, damit die Meldung freundlich bleibt statt
  // eines rohen Datenbankfehlers.
  if (reportCount > 0) {
    return {
      error: `Dieses Fahrzeug ist in ${reportCount} Bericht${reportCount === 1 ? '' : 'en'} eingetragen und kann nicht gelöscht werden - stattdessen deaktivieren.`,
    };
  }

  await prisma.vehicle.delete({ where: { id: vehicleId } });
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export interface DeleteReportState {
  error?: string;
}

/** Manuelles Löschen-Pendant zum 14-Tage-Aufbewahrungs-Cron (api/cron/report-retention) - Admins
 * können einen abgegebenen Bericht auch vor Ablauf der Frist entfernen. Löscht das gespeicherte PDF
 * (falls eines erzeugt wurde) IMMER mit, nie nur die DB-Zeile - ein verwaistes S3-Objekt hätte
 * keinen Zweck mehr, sobald die App selbst keinen Bezug mehr dazu hat. ReportMember/ReportQuantity
 * werden per onDelete: Cascade automatisch mitgelöscht, ReportSequence bleibt unverändert (die
 * bereits vergebene Nummer wird nicht wiederverwendet). */
export async function deleteReport(reportId: string): Promise<DeleteReportState> {
  const user = await requireUser();

  const report = await prisma.report.findUnique({ where: { id: reportId } });
  if (!report) {
    return {};
  }
  assertPermission(canManageHeimatfeuerwehrFor(user, report.fireDepartmentId));

  // Kein Entwurf-Konzept mehr - jeder existierende Bericht hat ein PDF erzeugt (best-effort, kann bei
  // S3-Fehlern trotzdem gefehlt haben, DeleteObjectCommand ist idempotent gegen ein nicht existierendes
  // Objekt).
  const storageKey = reportPdfStorageKey(report.fireDepartmentId, report.number, report.submittedAt);
  try {
    await deleteReportPdf(storageKey);
  } catch (error) {
    // Best-effort wie überall bei S3 in diesem Modul (siehe notify-report-submitted.ts) - ein
    // Fehler beim Löschen des PDFs (z. B. S3 nicht erreichbar) darf das Löschen des Berichts selbst
    // nicht verhindern, sonst bliebe ein nicht mehr gewollter Bericht auf unbestimmte Zeit stehen.
    console.error(`PDF für Bericht ${reportId} konnte nicht gelöscht werden:`, error);
  }

  await prisma.report.delete({ where: { id: reportId } });
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export interface AtemschutzFormState {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
}

export async function updateAtemschutzStatus(
  userId: string,
  _prevState: AtemschutzFormState,
  formData: FormData,
): Promise<AtemschutzFormState> {
  const user = await requireUser();

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { homeOrganizationId: true } });
  if (!target) {
    return { error: 'Benutzer wurde nicht gefunden.' };
  }
  assertPermission(canManageHeimatfeuerwehrFor(user, target.homeOrganizationId));

  const { atemschutz } = await getOrganizationFeatures(target.homeOrganizationId);
  if (!atemschutz) {
    return { error: 'Das Modul Atemschutzgeräteträger ist für diese Feuerwehr deaktiviert.' };
  }

  const parsed = atemschutzSchema.safeParse(parseAtemschutzFormData(formData));
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const data = parsed.data;

  await prisma.user.update({
    where: { id: userId },
    data: {
      atemschutzUntersuchungAm: data.atemschutzUntersuchungAm ? new Date(data.atemschutzUntersuchungAm) : null,
      atemschutzGueltigBis: data.atemschutzGueltigBis ? new Date(data.atemschutzGueltigBis) : null,
      atemschutzFinnentestAm: data.atemschutzFinnentestAm ? new Date(data.atemschutzFinnentestAm) : null,
      atemschutzTauglichkeitsart: data.atemschutzTauglichkeitsart || null,
      atemschutzFinnentestTauglichkeitsart: data.atemschutzFinnentestTauglichkeitsart || null,
    },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export interface AtemschutzSachbearbeiterState {
  success?: boolean;
  error?: string;
}

const sachbearbeiterEmailSchema = z.union([z.literal(''), z.string().trim().email('Ungültige E-Mail-Adresse.')]);

/** Leere Eingabe ist gültig (= keine tägliche Warn-E-Mail für diese Feuerwehr), anders als die
 * verpflichtenden Empfänger-Felder auf /admin/email. */
export async function setAtemschutzSachbearbeiter(
  organizationId: string,
  _prevState: AtemschutzSachbearbeiterState,
  formData: FormData,
): Promise<AtemschutzSachbearbeiterState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const { atemschutz } = await getOrganizationFeatures(organizationId);
  if (!atemschutz) {
    return { error: 'Das Modul Atemschutzgeräteträger ist für diese Feuerwehr deaktiviert.' };
  }

  const parsed = sachbearbeiterEmailSchema.safeParse(formData.get('email'));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Ungültige E-Mail-Adresse.' };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { atemschutzSachbearbeiterEmail: parsed.data || null },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

export interface WappenUploadState {
  error?: string;
  success?: boolean;
}

const MAX_WAPPEN_SIZE_BYTES = 2 * 1024 * 1024;
const WAPPEN_OUTPUT_MIME_TYPE = 'image/png';

/** Wappen-Bild für die mobile Tab-Bar/Startbildschirm (Startbildschirm-Brief.md §3) - Bytes in
 * Postgres, analog zum PDF-Upload in admin/drohnen/actions.ts (uploadDroneDocument).
 *
 * Security-Review S3: der Client-gesetzte Multipart-Content-Type ist nur die erste, nicht die
 * einzige Prüfung - `image/svg+xml` erfüllte die frühere `startsWith('image/')`-Prüfung ebenso,
 * und die Auslieferungsroute gab die Bytes unverändert mit genau diesem Content-Type zurück, was
 * eingebettetes `<script>` im Session-Kontext jedes angemeldeten Benutzers ausgeführt hätte. Die
 * Allowlist schließt SVG (und alles andere) aus, und das Bild wird zusätzlich mit dem ohnehin
 * vorhandenen `sharp` neu encodiert (immer als PNG) statt die Original-Bytes zu übernehmen - das
 * entfernt eingebetteten Inhalt zuverlässig, unabhängig davon, was die Datei tatsächlich enthielt,
 * und schlägt für eine Datei, die trotz passendem MIME-Typ kein echtes Bild ist, kontrolliert fehl
 * statt sie unverändert zu speichern. `wappenImageMimeType` ist damit ab jetzt immer der von uns
 * selbst gesetzte, feste Wert - nie mehr der vom Client behauptete.
 */
export async function setOrganizationWappen(
  organizationId: string,
  _prevState: WappenUploadState,
  formData: FormData,
): Promise<WappenUploadState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Bitte eine Bilddatei auswählen.' };
  }
  if (!ALLOWED_WAPPEN_MIME_TYPES.includes(file.type)) {
    return { error: 'Nur PNG-, JPEG-, WebP- oder GIF-Bilder sind erlaubt.' };
  }
  if (file.size > MAX_WAPPEN_SIZE_BYTES) {
    return { error: 'Die Datei ist zu groß (maximal 2 MB).' };
  }

  let data: Uint8Array<ArrayBuffer>;
  try {
    const reencoded = await sharp(Buffer.from(await file.arrayBuffer())).png().toBuffer();
    // sharp's toBuffer() types its result as Buffer<ArrayBufferLike> (could in principle be
    // backed by a SharedArrayBuffer), while Prisma's Bytes field wants Uint8Array<ArrayBuffer> -
    // copying into a freshly allocated, definitely-plain ArrayBuffer sidesteps the mismatch
    // without any unsafe cast.
    const freshBuffer = new ArrayBuffer(reencoded.byteLength);
    data = new Uint8Array(freshBuffer);
    data.set(reencoded);
  } catch {
    return { error: 'Datei konnte nicht als Bild gelesen werden.' };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { wappenImageData: data, wappenImageMimeType: WAPPEN_OUTPUT_MIME_TYPE },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
  return { success: true };
}

export async function removeOrganizationWappen(organizationId: string): Promise<void> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  await prisma.organization.update({
    where: { id: organizationId },
    data: { wappenImageData: null, wappenImageMimeType: null },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
}

/** Gemeinsames Schema für jedes "Chip-Liste aus E-Mail-Adressen"-Feld (Fahrzeug-Reservierungen,
 * Foto-Upload-Benachrichtigung, ...): das Formular sendet die aktuelle Chip-Liste als JSON-String in
 * einem einzigen Hidden-Feld statt mehrerer gleichnamiger Felder - einfacher zu parsen als
 * FormData.getAll() und funktioniert identisch mit/ohne JavaScript (Server Actions unterstützen
 * ohnehin kein natives Multi-Input für eine dynamische Chip-Liste). */
const emailListSchema = z
  .string()
  .transform((raw) => (raw ? (JSON.parse(raw) as unknown) : []))
  .pipe(z.array(z.string().trim().email('Ungültige E-Mail-Adresse.')).max(20, 'Höchstens 20 Adressen.'));

export interface FahrzeugReservierungEmailsState {
  success?: boolean;
  error?: string;
}

/** War ursprünglich eine einzelne optionale Adresse (leer = keine Freigabe nötig, neue
 * Reservierungen werden sofort genehmigt - siehe createVehicleBooking); auf ausdrücklichen Wunsch
 * auf mehrere Adressen umgebaut, exakt nach dem Vorbild von setPhotoUploadNotificationEmails unten
 * (gleiches Chip-Listen-JSON-Feld, gleiche emailListSchema). Leeres Array bedeutet weiterhin "keine
 * Freigabe nötig". */
export async function setFahrzeugReservierungEmails(
  organizationId: string,
  _prevState: FahrzeugReservierungEmailsState,
  formData: FormData,
): Promise<FahrzeugReservierungEmailsState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const parsed = emailListSchema.safeParse(formData.get('emails'));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { fahrzeugReservierungEmails: [...new Set(parsed.data)] },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

export interface PhotoUploadNotificationEmailsState {
  success?: boolean;
  error?: string;
}

/** GitHub Issue #19: Benachrichtigung bei neuen Foto-Upload-Ordnern - anders als
 * atemschutzSachbearbeiterEmail ein Array, da hier ausdrücklich mehrere Adressen möglich sein sollen
 * (siehe Kommentar auf Organization.photoUploadNotificationEmails). */
export async function setPhotoUploadNotificationEmails(
  organizationId: string,
  _prevState: PhotoUploadNotificationEmailsState,
  formData: FormData,
): Promise<PhotoUploadNotificationEmailsState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const parsed = emailListSchema.safeParse(formData.get('emails'));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { photoUploadNotificationEmails: [...new Set(parsed.data)] },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

export interface IcsImportUrlState {
  success?: boolean;
  error?: string;
}

const icsImportUrlSchema = z.union([
  z.literal(''),
  z.string().trim().url('Ungültige URL.').refine((value) => value.startsWith('https://') || value.startsWith('http://'), {
    message: 'Die URL muss mit http:// oder https:// beginnen.',
  }),
]);

/** Leere Eingabe ist gültig (= kein ICS-Import für diese Feuerwehr). Öffentliche .ics-Feeds
 * (z. B. ein Google-Kalender-Freigabelink) enthalten kein Geheimnis, daher anders als
 * facebookPageAccessToken keine Maskierung/"leer lassen = unverändert"-Logik nötig - die
 * tatsächliche URL wird im Formular immer im Klartext angezeigt. */
export async function setIcsImportUrl(
  organizationId: string,
  _prevState: IcsImportUrlState,
  formData: FormData,
): Promise<IcsImportUrlState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const parsed = icsImportUrlSchema.safeParse(formData.get('icsImportUrl'));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Ungültige URL.' };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      icsImportUrl: parsed.data || null,
      // Ein Adresswechsel macht den letzten Fehler/Sync-Zeitpunkt der ALTEN Quelle bedeutungslos -
      // sonst würde "Zuletzt synchronisiert" nach dem Ändern der URL fälschlich einen alten,
      // erfolgreichen Sync-Zeitpunkt der vorherigen Quelle zeigen.
      icsImportLastSyncAt: null,
      icsImportLastSyncError: null,
    },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

export interface IcsImportTriggerState {
  success?: boolean;
  error?: string;
  imported?: number;
  updated?: number;
  removed?: number;
}

/** "Jetzt synchronisieren" - ruft exakt dieselbe Sync-Funktion wie der 5-Minuten-Cron
 * (api/cron/kalender-ics-sync) auf, für einen sofortigen End-zu-Ende-Test nach dem Setzen der
 * URL, statt auf den nächsten Cron-Lauf warten zu müssen (gleiches Prinzip wie der manuelle
 * "System Check"-Button auf /admin/status, der dieselbe Funktion wie der tägliche Cron aufruft). */
export async function triggerIcsImportNow(organizationId: string): Promise<IcsImportTriggerState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { icsImportUrl: true },
  });
  if (!organization?.icsImportUrl) {
    return { error: 'Keine ICS-Kalender-URL hinterlegt.' };
  }

  try {
    const result = await syncIcsCalendarForOrganization(organizationId, organization.icsImportUrl);
    await prisma.organization.update({
      where: { id: organizationId },
      data: { icsImportLastSyncAt: new Date(), icsImportLastSyncError: null },
    });
    revalidatePath('/admin/heimatfeuerwehr');
    revalidatePath('/kalender');
    return { success: true, ...result };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unbekannter Fehler beim Synchronisieren.';
    await prisma.organization.update({
      where: { id: organizationId },
      data: { icsImportLastSyncAt: new Date(), icsImportLastSyncError: message },
    });
    revalidatePath('/admin/heimatfeuerwehr');
    return { error: message };
  }
}

export interface GoogleCalendarConfigState {
  success?: boolean;
  error?: string;
}

const MAX_SERVICE_ACCOUNT_JSON_SIZE_BYTES = 100 * 1024;

/**
 * Nimmt die hochgeladene Google-Service-Account-JSON-Datei + die Ziel-Kalender-ID entgegen - siehe
 * docs/superpowers/specs/2026-08-04-google-calendar-push-sync-design.md. Testet die Zugangsdaten
 * einmal echt gegen Google (verifyServiceAccountCredentials), BEVOR irgendetwas gespeichert wird,
 * damit eine falsche/kaputte Datei nie unbrauchbar in der Datenbank landet. Die Kalender-ID wird nur
 * validiert, wenn tatsächlich eine neue Datei hochgeladen wird - ein reines Ändern der Kalender-ID
 * ohne neue Datei ist ebenfalls erlaubt (dann bleiben die bestehenden Zugangsdaten unverändert).
 */
export async function setGoogleCalendarCredentials(
  organizationId: string,
  _prevState: GoogleCalendarConfigState,
  formData: FormData,
): Promise<GoogleCalendarConfigState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const calendarId = String(formData.get('googleCalendarId') ?? '').trim();
  if (!calendarId) {
    return { error: 'Bitte eine Google Kalender-ID angeben.' };
  }

  const file = formData.get('file');
  const hasNewFile = file instanceof File && file.size > 0;

  if (!hasNewFile) {
    await prisma.organization.update({ where: { id: organizationId }, data: { googleCalendarId: calendarId } });
    revalidatePath('/admin/heimatfeuerwehr');
    return { success: true };
  }

  if (file.size > MAX_SERVICE_ACCOUNT_JSON_SIZE_BYTES) {
    return { error: 'Die Datei ist zu groß (maximal 100 KB) - das sieht nicht nach einer Service-Account-JSON-Datei aus.' };
  }

  const raw = await file.text();
  try {
    await verifyServiceAccountCredentials(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Zugangsdaten konnten nicht überprüft werden.';
    return { error: `Zugangsdaten ungültig: ${message}` };
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      googleCalendarServiceAccountJson: raw,
      googleCalendarId: calendarId,
      // Neue Zugangsdaten machen den letzten Fehler/Sync-Zeitpunkt der ALTEN Datei bedeutungslos -
      // gleiches Prinzip wie beim Ändern der icsImportUrl.
      googleCalendarLastSyncAt: null,
      googleCalendarLastSyncError: null,
    },
  });

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

export async function removeGoogleCalendarCredentials(organizationId: string): Promise<void> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  await prisma.organization.update({
    where: { id: organizationId },
    data: {
      googleCalendarServiceAccountJson: null,
      googleCalendarId: null,
      googleCalendarLastSyncAt: null,
      googleCalendarLastSyncError: null,
    },
  });

  revalidatePath('/admin/heimatfeuerwehr');
}

export interface FeatureToggleState {
  error?: string;
}

/** Optimistisches Umschalten der beiden Funktions-Flags (Funktionsschalter-Brief.md §2) - sofortiges
 * Speichern ohne separaten Speichern-Button, feature-toggle-row.tsx macht das eigentliche optimistische
 * UI-Update und rollt bei einem Fehler zurück. Facebook kann nur aktiviert werden, wenn bereits ein
 * Zugangstoken hinterlegt ist - ein manipulierter Request ohne Token darf das Flag auch serverseitig
 * nicht setzen (Brief-Abnahmekriterium), daher die Prüfung hier statt nur im disabled-Attribut des
 * Switches. */
export async function setOrganizationFeature(
  organizationId: string,
  feature: OrganizationFeatureKey,
  enabled: boolean,
): Promise<FeatureToggleState> {
  const user = await requireUser();
  const result = await setOrganizationFeatureAs(user, organizationId, feature, enabled);
  if (result.error) return { error: result.error };

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
  return {};
}

export interface ReportRecipientsState {
  success?: boolean;
  error?: string;
}

/** Empfänger des Berichts je Berichtsart (E-Mail mit PDF) - Chip-Liste wie bei den übrigen E-Mail-Listen. */
/** Meldungen, die `report-type-settings.ts` bewusst wirft und die der Admin so lesen darf. */
const REPORT_TYPE_BUSINESS_ERRORS = new Set([
  'Berichtsarten gibt es nur für Feuerwehren.',
  'Diese Berichtsart ist nicht verfügbar.',
]);

/** Fachliche Meldung durchreichen, jeden anderen Fehler (z. B. Datenbankausfall) loggen und allgemein melden. */
function reportTypeSaveErrorMessage(error: unknown): string {
  if (error instanceof Error && REPORT_TYPE_BUSINESS_ERRORS.has(error.message)) return error.message;
  console.error('Berichtsart konnte nicht gespeichert werden:', error);
  return 'Änderung konnte nicht gespeichert werden.';
}

export async function setReportTypeRecipients(
  organizationId: string,
  type: string,
  _prevState: ReportRecipientsState,
  formData: FormData,
): Promise<ReportRecipientsState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));
  if (!isActiveReportType(type)) return { error: 'Diese Berichtsart ist nicht verfügbar.' };

  const parsed = emailListSchema.safeParse(formData.get('emails'));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  }

  try {
    await saveReportTypeRecipients(organizationId, type, parsed.data);
  } catch (error) {
    return { error: reportTypeSaveErrorMessage(error) };
  }

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

/** Schaltet eine Berichtsart für die Feuerwehr ein/aus (gilt in der App und am iPad, bestehende Berichte bleiben). */
export async function setReportTypeEnabled(
  organizationId: string,
  type: string,
  enabled: boolean,
): Promise<{ error?: string }> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));
  if (!isActiveReportType(type)) return { error: 'Diese Berichtsart ist nicht verfügbar.' };

  try {
    await saveReportTypeEnabled(organizationId, type, enabled);
  } catch (error) {
    return { error: reportTypeSaveErrorMessage(error) };
  }

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
  return {};
}

/** Meldungen, die `notification-form-settings.ts`/`notification-form-constants.ts` bewusst werfen und die der Admin so lesen darf. */
const NOTIFICATION_FORM_BUSINESS_ERRORS = new Set([
  'Dieses Formular ist nicht verfügbar.',
  'Meldungen gibt es nur für Feuerwehren.',
  'Ungültige Eingabe.',
  'Höchstens 12 Produkte.',
]);

function notificationFormSaveErrorMessage(error: unknown): string {
  if (
    error instanceof Error &&
    (NOTIFICATION_FORM_BUSINESS_ERRORS.has(error.message) || /^Ein Produktname darf höchstens \d+ Zeichen haben\.$/.test(error.message))
  ) {
    return error.message;
  }
  console.error('Meldeformular konnte nicht gespeichert werden:', error);
  return 'Änderung konnte nicht gespeichert werden.';
}

/** Empfänger eines Meldeformulars (Getränkeautomat/Schadensmeldung) - Chip-Liste wie bei den Berichtsarten. */
export async function setNotificationFormRecipients(
  organizationId: string,
  form: string,
  _prevState: ReportRecipientsState,
  formData: FormData,
): Promise<ReportRecipientsState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));
  if (!isNotificationForm(form)) return { error: 'Dieses Formular ist nicht verfügbar.' };

  const parsed = emailListSchema.safeParse(formData.get('emails'));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.' };
  }

  try {
    await saveNotificationFormRecipients(organizationId, form, parsed.data);
  } catch (error) {
    return { error: notificationFormSaveErrorMessage(error) };
  }

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
  return { success: true };
}

/** Schaltet ein Meldeformular für die Feuerwehr ein/aus (gilt in der App und am iPad; Empfänger und Produkte bleiben). */
export async function setNotificationFormEnabled(
  organizationId: string,
  form: string,
  enabled: boolean,
): Promise<{ error?: string }> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));
  if (!isNotificationForm(form)) return { error: 'Dieses Formular ist nicht verfügbar.' };

  try {
    await saveNotificationFormEnabled(organizationId, form, enabled);
  } catch (error) {
    return { error: notificationFormSaveErrorMessage(error) };
  }

  revalidatePath('/admin/heimatfeuerwehr');
  revalidatePath('/meine-feuerwehr');
  return {};
}

/** Produktliste des Getränkeautomaten (Chip-Liste als JSON in einem Hidden-Feld; leer = Standardprodukte). */
export async function setDrinkProducts(
  organizationId: string,
  _prevState: ReportRecipientsState,
  formData: FormData,
): Promise<ReportRecipientsState> {
  const user = await requireUser();
  assertPermission(canManageHeimatfeuerwehrFor(user, organizationId));

  const raw = formData.get('products');
  let list: unknown = [];
  if (typeof raw === 'string' && raw.length > 0) {
    try {
      list = JSON.parse(raw);
    } catch {
      return { error: 'Ungültige Eingabe.' };
    }
  }
  const parsed = parseDrinkProducts(list);
  if (!parsed.ok) return { error: parsed.error };

  try {
    await saveDrinkProducts(organizationId, parsed.value);
  } catch (error) {
    return { error: notificationFormSaveErrorMessage(error) };
  }

  revalidatePath('/admin/heimatfeuerwehr');
  return { success: true };
}

export interface DashboardModuleState {
  error?: string;
}

/** Schwarzes Brett speichern (doc = null leert es). Recht und Inhalt werden hier serverseitig neu geprüft. */
export async function saveBulletinBoard(organizationId: string, doc: unknown): Promise<DashboardModuleState> {
  const user = await requireUser();
  const result = await saveBulletinBoardAs(user, organizationId, doc);
  if (result.error) return { error: result.error };
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}

export async function saveMonthlyDuty(
  organizationId: string,
  month: string,
  vehicleCleaning: string,
  socialEvening: string,
): Promise<DashboardModuleState> {
  const user = await requireUser();
  const result = await saveMonthlyDutyAs(user, { organizationId, month, vehicleCleaning, socialEvening });
  if (result.error) return { error: result.error };
  revalidatePath('/admin/heimatfeuerwehr');
  return {};
}
