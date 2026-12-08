import { Footer } from '@/components/layout/footer';
import { APP_URL } from '@/lib/dashboard/qr-code';

export const metadata = {
  title: 'App installieren — APP-17',
  robots: { index: false, follow: false },
};

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=at.bfkdostpoelten.app&hl=de_AT';

/** Öffentliche, statische Zielseite des QR-Codes auf dem Dashboard Feuerwehrhaus: erklärt, wie die App auf
 * Android (Play Store) und iPhone (Zum Home-Bildschirm, bis die App im App Store ist) installiert wird, und
 * mit welcher E-Mail-Adresse man sich anmeldet. Bewusst ohne Login - die Seite steht in PUBLIC_PATH_PREFIXES
 * in src/middleware.ts. */
export default function AppInstallierenPage() {
  const appHost = APP_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const appHref = `${APP_URL.replace(/\/$/, '')}/`;

  return (
    <div className="pt-safe flex min-h-screen flex-col bg-[#f6f6f7]">
      <header className="bg-[#1c1c1e] px-4 py-5 text-white">
        <div className="mx-auto flex w-full max-w-2xl items-center gap-4">
          <img src="/wappen-bfkdo.png" alt="Wappen BFKDO St. Pölten" className="h-14 w-auto shrink-0 rounded bg-white p-1" />
          <div>
            <h1 className="text-xl font-semibold leading-tight">APP-17 installieren</h1>
            <p className="text-sm text-neutral-300">BFKDO St. Pölten</p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
        <p className="mb-5 text-neutral-700">Wähle dein Gerät:</p>

        <div className="space-y-5">
          <section className="rounded-lg border-l-4 border-brand bg-white p-5 shadow">
            <h2 className="mb-1 text-lg font-semibold text-neutral-900">Android</h2>
            <p className="mb-4 text-sm text-neutral-600">Die App gibt es im Google Play Store.</p>
            <a
              href={PLAY_STORE_URL}
              className="inline-flex w-full items-center justify-center rounded-md bg-brand px-5 py-3 text-base font-semibold text-white hover:bg-brand-dark sm:w-auto"
            >
              Im Play Store öffnen
            </a>
          </section>

          <section className="rounded-lg border-l-4 border-brand bg-white p-5 shadow">
            <h2 className="mb-1 text-lg font-semibold text-neutral-900">iPhone</h2>
            <p className="mb-4 text-sm text-neutral-600">
              Die App im Apple App Store folgt demnächst. Bis dahin lässt sich APP-17 über den Home-Bildschirm
              wie eine App nutzen:
            </p>
            <ol className="space-y-3 text-sm text-neutral-800">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1c1c1e] text-xs font-semibold text-white">1</span>
                <span>
                  Öffne{' '}
                  <a href={appHref} className="font-semibold text-brand-dark underline">
                    {appHost}
                  </a>{' '}
                  in <strong>Safari</strong>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1c1c1e] text-xs font-semibold text-white">2</span>
                <span>
                  Tippe auf das <strong>Teilen-Symbol</strong> (Quadrat mit Pfeil nach oben) in der unteren Leiste.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1c1c1e] text-xs font-semibold text-white">3</span>
                <span>
                  Wähle <strong>&bdquo;Zum Home-Bildschirm&ldquo;</strong> und bestätige mit <strong>&bdquo;Hinzufügen&ldquo;</strong>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1c1c1e] text-xs font-semibold text-white">4</span>
                <span>Starte APP-17 künftig über das neue Symbol auf deinem Home-Bildschirm.</span>
              </li>
            </ol>
          </section>

          <section className="rounded-lg bg-white p-5 shadow">
            <h2 className="mb-2 text-lg font-semibold text-neutral-900">Anmeldung</h2>
            <p className="text-sm text-neutral-800">
              Verwende deine offiziell bei der Feuerwehr hinterlegte E-Mail-Adresse. Wenn du eine{' '}
              <strong>feuerwehr.gv.at</strong>-E-Mail-Adresse besitzt, ist diese primär zu verwenden.
            </p>
            <p className="mt-3 text-sm text-neutral-600">
              Noch kein Konto?{' '}
              <a href="/registrieren" className="font-semibold text-brand-dark underline">
                Hier registrieren
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}
