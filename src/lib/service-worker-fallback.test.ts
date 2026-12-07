import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SW_SOURCE = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');
const ORIGIN = 'https://app.example.test';

type FetchHandler = (event: { request: { method: string; mode: string; url: string }; respondWith: (response: Promise<Response>) => void }) => void;

/** Führt public/sw.js mit nachgebauten Service-Worker-Funktionen aus und gibt den fetch-Handler zurück. */
function loadServiceWorker(options: { cached: Record<string, Response>; online: boolean }) {
  const handlers: Record<string, FetchHandler> = {};
  const sandbox = {
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, handler: FetchHandler) => {
        handlers[type] = handler;
      },
      skipWaiting: () => Promise.resolve(),
      clients: { claim: () => Promise.resolve() },
    },
    caches: {
      match: async (key: string | { url: string }) => options.cached[typeof key === 'string' ? key : new URL(key.url).pathname],
    },
    fetch: async () => {
      if (!options.online) throw new TypeError('Failed to fetch');
      return new Response('online');
    },
    Response,
    URL,
    console,
  };
  runInNewContext(SW_SOURCE, sandbox);
  return handlers.fetch;
}

async function respond(handler: FetchHandler, request: { method: string; mode: string; url: string }): Promise<Response | null> {
  let result: Promise<Response> | null = null;
  handler({ request, respondWith: (response) => (result = response) });
  return result ? await result : null;
}

const navigate = (path: string) => ({ method: 'GET', mode: 'navigate', url: `${ORIGIN}${path}` });

describe('Service Worker: Offline-Fallback', () => {
  const kalenderPage = new Response('offline-kalender');
  const offlinePage = new Response('offline.html');

  it('leitet eine fehlgeschlagene Navigation zu einer anderen Seite auf /offline-kalender um (statt dessen HTML unter falscher Adresse auszuliefern)', async () => {
    const handler = loadServiceWorker({ cached: { '/offline-kalender': kalenderPage }, online: false });
    const response = await respond(handler, navigate('/meine-feuerwehr'));
    expect(response?.status).toBe(302);
    expect(response?.headers.get('location')).toBe(`${ORIGIN}/offline-kalender`);
  });

  it('liefert den gespeicherten Offline-Kalender unter seiner eigenen Adresse aus (keine Umleitungsschleife)', async () => {
    const handler = loadServiceWorker({ cached: { '/offline-kalender': kalenderPage }, online: false });
    const response = await respond(handler, navigate('/offline-kalender'));
    expect(response).toBe(kalenderPage);
  });

  it('fällt ohne gespeicherten Kalender auf offline.html zurück', async () => {
    const handler = loadServiceWorker({ cached: { '/offline.html': offlinePage }, online: false });
    const response = await respond(handler, navigate('/meine-feuerwehr'));
    expect(response).toBe(offlinePage);
  });

  it('bedient /_next/-Dateien bei Netzfehler aus dem Zwischenspeicher', async () => {
    const chunk = new Response('chunk');
    const handler = loadServiceWorker({ cached: { '/_next/static/a.js': chunk }, online: false });
    const response = await respond(handler, { method: 'GET', mode: 'no-cors', url: `${ORIGIN}/_next/static/a.js` });
    expect(response).toBe(chunk);
  });

  it('gibt bei funktionierendem Netz immer die frische Antwort zurück', async () => {
    const handler = loadServiceWorker({ cached: { '/offline-kalender': kalenderPage }, online: true });
    const response = await respond(handler, navigate('/meine-feuerwehr'));
    expect(await response?.text()).toBe('online');
  });

  it('fasst andere Anfragen (POST, Bilder) nicht an', async () => {
    const handler = loadServiceWorker({ cached: {}, online: false });
    expect(await respond(handler, { method: 'POST', mode: 'navigate', url: `${ORIGIN}/x` })).toBeNull();
    expect(await respond(handler, { method: 'GET', mode: 'no-cors', url: `${ORIGIN}/bild.png` })).toBeNull();
  });
});
