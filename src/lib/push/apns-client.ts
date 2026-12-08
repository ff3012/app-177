import crypto from 'node:crypto';
import http2 from 'node:http2';
import type { PushPayload } from './web-push-client';

/**
 * Direkter Versand an Apple Push Notification service (APNs) für die iOS-App (Capacitor) - ohne Firebase:
 * das Gerät liefert den rohen APNs-Token, der Server spricht per HTTP/2 mit Apple und signiert mit dem
 * `.p8`-Schlüssel aus dem Apple-Developer-Konto (JWT, ES256). Bewusst nur Node-Bordmittel (`crypto`, `http2`),
 * keine zusätzliche Abhängigkeit. Gleiche Rückgabeform wie fcm-client.ts/web-push-client.ts, damit die
 * Aufrufer alle drei Wege gleich behandeln können.
 */

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  /** PEM-Inhalt der `.p8`-Datei (PKCS#8, EC P-256). */
  privateKey: string;
  /** Bundle-ID der App = `apns-topic`. */
  bundleId: string;
  /** TestFlight/App Store = production, direkt aus Xcode installierte Debug-Builds = sandbox. */
  environment: 'production' | 'sandbox';
}

export interface ApnsRequest {
  host: string;
  path: string;
  headers: Record<string, string>;
  body: string;
}

/** `status: 0` steht für einen Verbindungs-/Netzwerkfehler (keine Antwort von Apple). */
export interface ApnsResponse {
  status: number;
  body: string;
}

export type ApnsTransport = (requests: ApnsRequest[]) => Promise<ApnsResponse[]>;

interface ApnsTokenRecord {
  id: string;
  token: string;
}

const HOSTS = { production: 'api.push.apple.com', sandbox: 'api.sandbox.push.apple.com' } as const;

/** Liest die APNs-Einstellungen aus der Umgebung. Wirft mit klarer Meldung, wenn eine fehlt. */
export function loadApnsConfig(env: Record<string, string | undefined> = process.env): ApnsConfig {
  const read = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`iOS-Push ist nicht konfiguriert (${name} fehlt).`);
    return value;
  };
  return {
    keyId: read('APNS_KEY_ID'),
    teamId: read('APNS_TEAM_ID'),
    // In einer einzeiligen .env steht der Schlüssel mit maskierten Zeilenumbrüchen (\n).
    privateKey: read('APNS_KEY_P8').replace(/\\n/g, '\n'),
    bundleId: read('APNS_BUNDLE_ID'),
    environment: env.APNS_ENVIRONMENT === 'sandbox' ? 'sandbox' : 'production',
  };
}

/** Apple verlangt ein Provider-Token (JWT, ES256, Signatur als r||s statt DER). */
export function createApnsJwt(config: ApnsConfig, nowSeconds: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'ES256', kid: config.keyId });
  const payload = encode({ iss: config.teamId, iat: nowSeconds });
  const signature = crypto
    .sign('sha256', Buffer.from(`${header}.${payload}`), { key: config.privateKey, dsaEncoding: 'ieee-p1363' })
    .toString('base64url');
  return `${header}.${payload}.${signature}`;
}

export function buildApnsRequest(config: ApnsConfig, jwt: string, deviceToken: string, payload: PushPayload): ApnsRequest {
  const body: Record<string, unknown> = {
    aps: { alert: { title: payload.title, body: payload.body }, sound: 'default' },
  };
  // Eigener Schlüssel auf oberster Ebene: das Capacitor-Plugin liefert ihn im Tap-Ereignis als notification.data.url.
  if (payload.data?.url) body.url = payload.data.url;

  return {
    host: HOSTS[config.environment],
    path: `/3/device/${deviceToken.toLowerCase()}`, // das Capacitor-Plugin liefert den Token in Grossbuchstaben (Hex)
    headers: {
      authorization: `bearer ${jwt}`,
      'apns-topic': config.bundleId,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  };
}

// Apple: das Token darf höchstens 60 Minuten alt sein und nicht öfter als alle 20 Minuten erneuert werden.
const JWT_MAX_AGE_SECONDS = 45 * 60;
let cachedJwt: { jwt: string; issuedAt: number; keyId: string } | undefined;

function getJwt(config: ApnsConfig, nowSeconds: number): string {
  if (cachedJwt && cachedJwt.keyId === config.keyId && nowSeconds - cachedJwt.issuedAt < JWT_MAX_AGE_SECONDS) {
    return cachedJwt.jwt;
  }
  const jwt = createApnsJwt(config, nowSeconds);
  cachedJwt = { jwt, issuedAt: nowSeconds, keyId: config.keyId };
  return jwt;
}

/** Eine HTTP/2-Verbindung, alle Anfragen parallel darüber, danach wird sie wieder geschlossen. */
const http2Transport: ApnsTransport = (requests) => {
  if (requests.length === 0) return Promise.resolve([]);
  return new Promise((resolve) => {
    const session = http2.connect(`https://${requests[0].host}`);
    const failure = (message: string): ApnsResponse => ({ status: 0, body: message });
    let sessionError: string | undefined;
    session.on('error', (error) => {
      sessionError = error.message;
    });

    const pending = requests.map(
      (request) =>
        new Promise<ApnsResponse>((done) => {
          if (sessionError) return done(failure(sessionError));
          const stream = session.request({ ':method': 'POST', ':path': request.path, ...request.headers });
          let status = 0;
          let body = '';
          stream.setEncoding('utf8');
          stream.setTimeout(15_000, () => stream.close(http2.constants.NGHTTP2_CANCEL));
          stream.on('response', (headers) => {
            status = Number(headers[':status'] ?? 0);
          });
          stream.on('data', (chunk) => {
            body += chunk;
          });
          stream.on('end', () => done({ status, body }));
          stream.on('error', (error) => done(failure(error.message)));
          stream.on('close', () => done(status ? { status, body } : failure(sessionError ?? 'Verbindung geschlossen')));
          stream.end(request.body);
        }),
    );

    Promise.all(pending).then((responses) => {
      session.close();
      resolve(responses);
    });
  });
};

interface SendDeps {
  config?: ApnsConfig;
  transport?: ApnsTransport;
  nowSeconds?: number;
}

function reasonOf(body: string): string | undefined {
  try {
    return (JSON.parse(body) as { reason?: string }).reason;
  } catch {
    return undefined;
  }
}

/**
 * Sendet an alle übergebenen APNs-Tokens. Als veraltet (`staleIds`, wird vom Aufrufer gelöscht) gelten nur
 * Geräte, die Apple als abgemeldet/ungültig meldet: 410 (Unregistered) und 400 BadDeviceToken. Alles andere
 * (z. B. 403 abgelaufenes Provider-Token = Konfigurationsfehler, Netzwerkfehler) wird nur geloggt, damit ein
 * Fehler bei uns nicht alle Geräte-Tokens löscht.
 */
export async function sendPushToApnsTokens(
  tokens: ApnsTokenRecord[],
  payload: PushPayload,
  deps: SendDeps = {},
): Promise<{ sent: number; staleIds: string[] }> {
  if (tokens.length === 0) {
    return { sent: 0, staleIds: [] };
  }

  const config = deps.config ?? loadApnsConfig();
  const jwt = getJwt(config, deps.nowSeconds ?? Math.floor(Date.now() / 1000));
  const requests = tokens.map((t) => buildApnsRequest(config, jwt, t.token, payload));
  const responses = await (deps.transport ?? http2Transport)(requests);

  let sent = 0;
  const staleIds: string[] = [];
  responses.forEach((response, index) => {
    if (response.status === 200) {
      sent += 1;
      return;
    }
    const reason = reasonOf(response.body);
    if (response.status === 410 || (response.status === 400 && reason === 'BadDeviceToken')) {
      staleIds.push(tokens[index].id);
    } else {
      console.error(`APNs-Push an ein Token fehlgeschlagen (Status ${response.status}):`, reason ?? response.body);
    }
  });

  return { sent, staleIds };
}
