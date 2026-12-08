import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/lib/db/prisma';
import { getValidDashboardToken, touchDashboardTokenUsage } from '@/lib/dashboard/token';
import { getDashboardEvents, getDashboardVehicleBookings, getUpcomingVehicleBookingsCount } from '@/lib/dashboard/data';
import { generateAppQrCodeDataUri, APP_INSTALL_URL } from '@/lib/dashboard/qr-code';
import { ClockDisplay } from './clock-display';
import { HeightFittedList } from '@/components/dashboard/height-fitted-list';
import { FitText } from '@/components/dashboard/fit-text';
import { DashboardEventRow } from '@/components/dashboard/event-row';
import { BulletinBoard } from '@/components/dashboard/bulletin-board';
import { MonthlyDuties } from '@/components/dashboard/monthly-duties';
import { parseBulletinDoc, isBulletinEmpty } from '@/lib/dashboard/bulletin-doc';
import { getCurrentMonthlyDuty } from '@/lib/dashboard/module-store';
import { currentMonthVienna, monthLabel as dutyMonthLabel } from '@/lib/dashboard/duty-months';
import type { CachedFacebookPost } from '@/lib/facebook/fetch-posts';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const CATEGORY_COLOR: Record<string, string> = {
  ALLGEMEIN: '#e4322b',
  DROHNENGRUPPE: '#22a06b',
};
const SECTION_WIDE_COLOR = '#f0a92c';
// Gleicher Wert wie lib/calendar/layer-colors.ts's LAYER_COLORS.bezirk, aber bewusst hier als eigene
// Konstante dupliziert statt importiert - das Dashboard ist ein eigener, token-authentifizierter
// Kiosk-Rendering-Kontext (kein Session-Viewer, siehe getDashboardEvents), nicht Teil der
// Kalender-Sichtbarkeitslogik dieses Moduls.
const DISTRICT_WIDE_COLOR = '#5856d6';

function formatBookingDate(startsAt: Date): string {
  const now = new Date();
  const isToday = startsAt.toDateString() === now.toDateString();
  return isToday ? 'Heute' : startsAt.toLocaleDateString('de-AT', { day: '2-digit', month: '2-digit' });
}

function formatBookingTimeRange(startsAt: Date, endsAt: Date): string {
  const start = startsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  const end = endsAt.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
  return `${start}–${end}`;
}

export default async function DashboardPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = await getValidDashboardToken(token);
  if (!valid) {
    notFound();
  }

  await touchDashboardTokenUsage(valid.id);

  // "now" vorab, damit die Diensteinteilung des laufenden Monats parallel geladen werden kann (wird bei ausgeschaltetem Schalter ignoriert).
  const now = new Date();
  const [events, vehicleBookings, totalBookingsCount, qrCodeDataUri, organizationFull, facebookCache, currentDuty] = await Promise.all([
    getDashboardEvents(valid.organizationId),
    getDashboardVehicleBookings(valid.organizationId),
    getUpcomingVehicleBookingsCount(valid.organizationId),
    generateAppQrCodeDataUri(),
    prisma.organization.findUnique({ where: { id: valid.organizationId }, select: { name: true, facebookPageId: true, facebookPageAccessToken: true, featureFacebook: true, featureBulletinBoard: true, featureMonthlyDuties: true, bulletinBoard: true, bulletinUpdatedAt: true, bulletinUpdatedByName: true } }),
    prisma.facebookPostCache.findUnique({ where: { organizationId: valid.organizationId } }),
    getCurrentMonthlyDuty(valid.organizationId, now),
  ]);
  if (!organizationFull) {
    notFound();
  }

  const monthLabel = now.toLocaleDateString('de-AT', { month: 'long', year: 'numeric' });

  // Dashboard V2: "aktiv" = Schalter an UND Inhalt vorhanden; sonst verhält sich das Modul wie "aus" (nie eine leere Karte).
  // Ein nicht mehr zum Schema passendes Brett-Dokument blendet das Brett aus, statt den Kiosk-Bildschirm zu stören.
  const bulletinParsed = organizationFull.featureBulletinBoard && organizationFull.bulletinBoard ? parseBulletinDoc(organizationFull.bulletinBoard) : null;
  const bulletinDoc = bulletinParsed?.ok && !isBulletinEmpty(bulletinParsed.doc) ? bulletinParsed.doc : null;
  const duty = organizationFull.featureMonthlyDuties ? currentDuty : null;
  const showBulletin = bulletinDoc !== null;
  const showDuties = Boolean(duty && (duty.vehicleCleaning || duty.socialEvening));
  // Brett aktiv: nur die ersten 5 Termine (serverseitig gekürzt).
  const visibleEvents = showBulletin ? events.slice(0, 5) : events;
  // Einzige Quelle für die angezeigte App-URL (Footer + QR-Karte) - APP_INSTALL_URL (die Seite, auf die der
  // QR-Code zeigt) kommt aus qr-code.ts (process.env.AUTH_URL, mit Literal-Fallback), hier nur für die reine
  // Anzeige (ohne Protokoll/abschließenden Slash) aufbereitet.
  const appUrlDisplay = APP_INSTALL_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
  // Nur für die Dashboard-Kopfzeile ausgeschrieben ("Feuerwehr Wolfsgraben" statt "FF Wolfsgraben") -
  // Organization.name selbst bleibt unverändert (wird an vielen anderen Stellen der App als "FF ..."
  // erwartet/angezeigt, z. B. Verwaltung-Dropdowns), das ist eine reine Anzeige-Transformation hier.
  const organizationDisplayName = organizationFull.name.replace(/^FF /, 'Feuerwehr ');

  const posts = (facebookCache?.posts as CachedFacebookPost[] | undefined) ?? [];
  const newestPost = posts[0];
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const featuredPost =
    newestPost?.hasImage
      ? newestPost
      : posts.find((post) => post.hasImage && new Date(post.createdTime) >= thirtyDaysAgo);
  const compactPosts = posts.filter((post) => post.id !== featuredPost?.id);

  // Funktionsschalter-Brief.md §5: gilt sowohl wenn der Schalter aus ist als auch wenn nie ein Token
  // hinterlegt wurde - in beiden Fällen bekommt das Dashboard die "ohne Facebook"-Umschaltung (großes
  // WASTL, keine leere Facebook-Spalte), nicht nur eine leere Facebook-Spalte wie bisher.
  const facebookActive =
    organizationFull.featureFacebook &&
    Boolean(organizationFull.facebookPageId) &&
    Boolean(organizationFull.facebookPageAccessToken);

  const vehicleTableGridClass = facebookActive
    ? 'grid-cols-[clamp(70px,4.5vw,110px)_minmax(160px,1.6fr)_clamp(104px,6.5vw,150px)_minmax(120px,1.4fr)] gap-x-[18px]'
    : 'grid-cols-[clamp(56px,3.6vw,84px)_minmax(150px,1.15fr)_clamp(84px,5.2vw,112px)_minmax(110px,1fr)] gap-x-3';

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#f4f4f6] text-[#1c1c1e]" style={{ fontFamily: "'Barlow', system-ui, sans-serif" }}>
      <meta httpEquiv="refresh" content="300" />

      {/* ================= Kopf ================= */}
      <div
        className="flex flex-none items-center justify-between bg-white px-[clamp(20px,2.1vw,44px)]"
        style={{ height: 'clamp(84px, 9vh, 132px)', borderBottom: '4px solid #e4322b' }}
      >
        <div className="flex items-center gap-[22px]">
          <img src="/wappen-bfkdo.png" alt={`Wappen ${organizationDisplayName}`} className="h-[62px] w-[62px] object-contain" />
          <div className="flex flex-col gap-[5px]">
            <span className="text-[30px] font-bold leading-none tracking-[-0.01em]">{organizationDisplayName}</span>
            <span className="dash-section-label font-semibold uppercase leading-none tracking-[0.06em] text-[#6c6c70]">
              Bezirksfeuerwehrkommando St. Pölten
            </span>
          </div>
        </div>
        <ClockDisplay />
      </div>

      {/* ================= Inhalt ================= */}
      <div
        className={`grid min-h-0 flex-1 gap-[clamp(16px,1.5vw,32px)] overflow-hidden px-[clamp(20px,2.1vw,44px)] pt-[clamp(20px,2.1vw,44px)] grid-cols-1 [@media(max-aspect-ratio:1/1)]:grid-cols-1 dash-sm:grid-cols-[minmax(0,1fr)_minmax(340px,26vw)] ${
          facebookActive
            ? 'dash-md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_clamp(380px,27vw,560px)]'
            : 'dash-md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_clamp(500px,36.5vw,760px)]'
        }`}
      >
        {/* ---------- Spalte 1: Termine (+ Schwarzes Brett, Diensteinteilung) ---------- */}
        <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
          <div className="flex items-baseline justify-between">
            <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Kommende Termine</span>
            <span className="dash-secondary text-[#6c6c70]">{monthLabel}</span>
          </div>
          {visibleEvents.length === 0 ? (
            <div className="rounded-xl bg-white p-5 text-[#6c6c70] shadow-sm">Keine kommenden Termine.</div>
          ) : (
            // Brett aktiv: Termine nur so hoch wie nötig (schrumpfbar, damit das Brett seine Mindesthöhe behält);
            // sonst füllen sie die Spalte (bzw. den Rest über der Diensteinteilung).
            <div className={`flex min-h-0 flex-col ${showBulletin ? 'flex-[0_1_auto]' : 'flex-1'}`}>
              <HeightFittedList
                minVisible={showBulletin ? 3 : 4}
                maxVisible={showBulletin ? 5 : 10}
                gap="clamp(6px, 0.42vw, 12px)"
              >
                {visibleEvents.map((event) => {
                  const color =
                    event.category === 'ALLGEMEIN' && event.isDistrictWide
                      ? DISTRICT_WIDE_COLOR
                      : event.isSectionWide && event.category === 'ALLGEMEIN'
                        ? SECTION_WIDE_COLOR
                        : CATEGORY_COLOR[event.category];
                  return <DashboardEventRow key={event.id} event={event} color={color} />;
                })}
              </HeightFittedList>
            </div>
          )}
          {showBulletin && (
            <BulletinBoard doc={bulletinDoc} updatedAt={organizationFull.bulletinUpdatedAt} updatedByName={organizationFull.bulletinUpdatedByName} />
          )}
          {showDuties && duty && (
            <MonthlyDuties monthLabel={dutyMonthLabel(currentMonthVienna(now))} vehicleCleaning={duty.vehicleCleaning} socialEvening={duty.socialEvening} />
          )}
        </div>

        {/* ---------- Spalte 2: Fahrzeuge + WASTL (mit Facebook) bzw. Fahrzeuge + QR (ohne Facebook) ---------- */}
        <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
          <div className="flex items-baseline justify-between">
            <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Ausgeborgte Fahrzeuge</span>
            <span className="dash-secondary text-[#6c6c70]">Nächste 30 Tage</span>
          </div>
          <div
            className={`flex overflow-hidden rounded-xl bg-white shadow-sm ${
              facebookActive ? 'flex-none flex-col' : 'min-h-0 flex-1 flex-col'
            }`}
          >
            <div className={`grid ${vehicleTableGridClass} border-b-2 border-[#1c1c1e] px-6 py-3`}>
              <span className="dash-section-label font-semibold uppercase tracking-[0.1em]">Datum</span>
              <span className="dash-section-label font-semibold uppercase tracking-[0.1em]">Fahrzeug</span>
              <span className="dash-section-label font-semibold uppercase tracking-[0.1em]">Zeit</span>
              <span className="dash-section-label font-semibold uppercase tracking-[0.1em]">Ausgeborgt von</span>
            </div>
            {vehicleBookings.length === 0 ? (
              <div className="dash-secondary px-6 py-4 text-[#6c6c70]">Keine Fahrzeug-Reservierungen in den nächsten 30 Tagen.</div>
            ) : (
              <HeightFittedList minVisible={3} maxVisible={8}>
                {vehicleBookings.map((booking) => (
                  <div key={booking.id} className={`grid ${vehicleTableGridClass} items-center border-b border-[#f0f0f2] px-6 py-3`}>
                    <span className="dash-table-cell font-semibold">{formatBookingDate(booking.startsAt)}</span>
                    <span className="dash-table-cell overflow-hidden text-ellipsis whitespace-nowrap font-semibold">
                      {booking.vehicleTaktischeBezeichnung}
                    </span>
                    <span className="dash-table-cell" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
                      {formatBookingTimeRange(booking.startsAt, booking.endsAt)}
                    </span>
                    <span className="dash-secondary overflow-hidden text-ellipsis whitespace-nowrap text-[#48484c]">
                      {booking.borrowerName}
                    </span>
                  </div>
                ))}
              </HeightFittedList>
            )}
            <div className="dash-secondary flex-none px-6 py-3 text-[#6c6c70]">
              Buchung über die App unter „Meine Feuerwehr" · {totalBookingsCount}{' '}
              {totalBookingsCount === 1 ? 'Buchung' : 'Buchungen'} in den nächsten 30 Tagen
            </div>
          </div>
          {facebookActive && (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-white p-[18px_22px] shadow-sm">
              <div className="flex flex-none items-baseline justify-between">
                <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Lage Niederösterreich</span>
                <span className="dash-secondary text-[#6c6c70]">WASTL · Bezirksalarmzentralen</span>
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- proxied same-origin image, next/image's optimizer adds no value here */}
                <img
                  src="/api/wastl/overview"
                  alt="WASTL Lagekarte Niederösterreich mit Einsatzstatus je Bezirk"
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              </div>
              <div className="flex flex-none items-center justify-between border-t border-[#f0f0f2] pt-[10px]">
                <span className="dash-secondary flex items-center gap-4 text-[#48484c]">
                  <span className="flex items-center gap-[7px]">
                    <span className="h-[13px] w-[13px] rounded-[3px]" style={{ backgroundColor: '#5aa552' }} />
                    Normal
                  </span>
                  <span className="flex items-center gap-[7px]">
                    <span className="h-[13px] w-[13px] rounded-[3px]" style={{ backgroundColor: '#f2c14e' }} />
                    Erhöht
                  </span>
                  <span className="flex items-center gap-[7px]">
                    <span className="h-[13px] w-[13px] rounded-[3px]" style={{ backgroundColor: '#e06666' }} />
                    Stark
                  </span>
                </span>
              </div>
            </div>
          )}
          {!facebookActive && (
            <div className="flex flex-none items-center gap-4 rounded-xl bg-[#1c1c1e] p-[20px_22px]">
              <div className="flex aspect-square w-[clamp(56px,7vw,180px)] shrink items-center justify-center rounded-lg bg-white p-2">
                <img src={qrCodeDataUri} alt="QR-Code zum App-Download" className="h-full w-full" />
              </div>
              <div className="min-w-[220px] flex-1">
                <div className="mb-2 text-[22px] font-semibold leading-tight text-white">App installieren</div>
                <div className="dash-secondary mb-3 leading-snug text-[#c9c9ce]">Termine, Fahrzeuge und Atemschutz am Handy.</div>
                <FitText
                  minFontSizePx={14}
                  className="dash-secondary font-semibold text-white"
                  style={{ fontFamily: "'IBM Plex Mono', monospace" }}
                >
                  {appUrlDisplay}
                </FitText>
              </div>
            </div>
          )}
        </div>

        {/* ---------- Spalte 3: Facebook + QR (mit Facebook) bzw. WASTL groß (ohne Facebook) ---------- */}
        <div className="flex min-h-0 flex-col gap-5 overflow-hidden">
          {facebookActive ? (
            <>
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                <div className="flex flex-none items-baseline justify-between">
                  <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Aus unserer Feuerwehr</span>
                  <span className="dash-secondary text-[#6c6c70]">facebook.com/{organizationFull.facebookPageId}</span>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-hidden rounded-xl bg-white p-[22px] shadow-sm">
                  {featuredPost && (
                    <div className="flex-none">
                      <div className="mb-3.5 aspect-video w-full overflow-hidden rounded-lg">
                        {/* eslint-disable-next-line @next/next/no-img-element -- served from our own /api/facebook/image proxy */}
                        <img
                          src={`/api/facebook/image/${featuredPost.id}`}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="dash-secondary mb-2 text-[#6c6c70]" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
                        {new Date(featuredPost.createdTime).toLocaleDateString('de-AT')}
                      </div>
                      {featuredPost.message && (
                        <div className="text-[23px] font-semibold leading-snug" style={{ textWrap: 'pretty' }}>
                          {featuredPost.message.split('\n')[0]}
                        </div>
                      )}
                    </div>
                  )}

                  {compactPosts.length > 0 && (
                    <HeightFittedList minVisible={2} maxVisible={6}>
                      {compactPosts.map((post) => (
                        <div key={post.id} className="flex items-baseline gap-4 border-t border-[#f0f0f2] pt-3.5 first:border-t-0 first:pt-0">
                          <span
                            className="dash-secondary w-[100px] flex-none text-[#6c6c70]"
                            style={{ fontFamily: "'IBM Plex Mono', monospace" }}
                          >
                            {new Date(post.createdTime).toLocaleDateString('de-AT')}
                          </span>
                          <span className="dash-table-cell flex-1 font-semibold" style={{ textWrap: 'pretty' }}>
                            {post.message?.split('\n')[0] ?? ''}
                          </span>
                        </div>
                      ))}
                    </HeightFittedList>
                  )}

                  {!featuredPost && compactPosts.length === 0 && (
                    <div className="flex min-h-0 flex-1 items-center justify-center">
                      <span className="dash-secondary text-[#6c6c70]">Noch keine Beiträge.</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-none items-center gap-4 rounded-xl bg-[#1c1c1e] p-[20px_22px]">
                <div className="flex aspect-square w-[clamp(56px,7vw,180px)] shrink items-center justify-center rounded-lg bg-white p-2">
                  <img src={qrCodeDataUri} alt="QR-Code zum App-Download" className="h-full w-full" />
                </div>
                <div className="min-w-[220px] flex-1">
                  <div className="mb-2 text-[22px] font-semibold leading-tight text-white">App installieren</div>
                  <div className="dash-secondary mb-3 leading-snug text-[#c9c9ce]">Termine, Fahrzeuge und Atemschutz am Handy.</div>
                  <FitText
                    minFontSizePx={14}
                    className="dash-secondary font-semibold text-white"
                    style={{ fontFamily: "'IBM Plex Mono', monospace" }}
                  >
                    {appUrlDisplay}
                  </FitText>
                </div>
              </div>
            </>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden rounded-xl bg-white p-[18px_22px] shadow-sm">
              <div className="flex flex-none items-baseline justify-between">
                <span className="dash-section-label font-bold uppercase tracking-[0.15em] text-[#6c6c70]">Lage Niederösterreich</span>
                <span className="dash-secondary text-[#6c6c70]">WASTL · Bezirksalarmzentralen</span>
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- proxied same-origin image, next/image's optimizer adds no value here */}
                <img
                  src="/api/wastl/overview"
                  alt="WASTL Lagekarte Niederösterreich mit Einsatzstatus je Bezirk"
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              </div>
              <div className="flex flex-none items-center justify-between border-t border-[#f0f0f2] pt-[10px]">
                <span className="dash-secondary flex items-center gap-4 text-[#48484c]">
                  <span className="flex items-center gap-[7px]">
                    <span className="h-[13px] w-[13px] rounded-[3px]" style={{ backgroundColor: '#5aa552' }} />
                    Normal
                  </span>
                  <span className="flex items-center gap-[7px]">
                    <span className="h-[13px] w-[13px] rounded-[3px]" style={{ backgroundColor: '#f2c14e' }} />
                    Erhöht
                  </span>
                  <span className="flex items-center gap-[7px]">
                    <span className="h-[13px] w-[13px] rounded-[3px]" style={{ backgroundColor: '#e06666' }} />
                    Stark
                  </span>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================= Fuß ================= */}
      <div
        className="flex flex-none items-center justify-between border-t border-[#e0e0e4] px-[clamp(20px,2.1vw,44px)]"
        style={{ height: 'clamp(40px, 5vh, 62px)' }}
      >
        <span className="dash-secondary text-[#6c6c70]">Dashboard Feuerwehrhaus · Anzeige aktualisiert sich automatisch</span>
        <span className="dash-secondary text-[#6c6c70]">
          Zuletzt aktualisiert {now.toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })} · Quellen: APP-17, WASTL
          Niederösterreich{facebookActive ? ', Facebook' : ''}
        </span>
      </div>
    </div>
  );
}
