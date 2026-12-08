import { requireUser } from '@/lib/auth/session';
import { getIcalToken } from '@/lib/calendar/ical-token-store';
import { buildIcalUrls } from '@/lib/calendar/ical-token';
import { IcalPanel } from './ical-panel';

export default async function PersoenlicheIcalUrlPage() {
  const user = await requireUser();
  const info = await getIcalToken(user.id);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] font-bold text-ink">Persönliche iCAL URL</h1>
      <div className="max-w-[640px] space-y-3 text-[15px] text-ink-muted">
        <p>
          Mit diesem Link kannst du deine Termine aus APP-17 in deiner Kalender-App (Google Kalender, Apple Kalender,
          Outlook, …) abonnieren. Er enthält die Termine, die du auch im Kalender der App siehst – inklusive deiner
          Drohnengruppe und der Sondergruppen, die du dort eingeblendet hast.
        </p>
        <p>
          Änderst du in der App den Filter, gilt das beim nächsten Aktualisieren deiner Kalender-App automatisch (je
          nach App dauert das einige Minuten bis Stunden).
        </p>
        <p className="font-semibold text-ink">
          Gib den Link nicht weiter: Wer ihn kennt, sieht deine Termine ohne Anmeldung.
        </p>
      </div>
      <IcalPanel
        urls={info ? buildIcalUrls(info.token) : null}
        createdAtLabel={info ? info.createdAt.toLocaleDateString('de-AT', { timeZone: 'Europe/Vienna' }) : null}
      />
    </div>
  );
}
