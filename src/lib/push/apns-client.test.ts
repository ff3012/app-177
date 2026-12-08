import crypto from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  buildApnsRequest,
  createApnsJwt,
  loadApnsConfig,
  sendPushToApnsTokens,
  type ApnsConfig,
  type ApnsRequest,
  type ApnsResponse,
} from './apns-client';

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const config: ApnsConfig = {
  keyId: 'ABC123DEFG',
  teamId: 'TEAM123456',
  privateKey: PEM,
  bundleId: 'at.bfkdostpoelten.app',
  environment: 'production',
};

function decode(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

describe('createApnsJwt', () => {
  it('erzeugt ein gültiges ES256-Token mit Schlüssel-ID, Team-ID und Ausstellzeit', () => {
    const jwt = createApnsJwt(config, 1_700_000_000);
    const [header, payload, signature] = jwt.split('.');
    expect(decode(header)).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(decode(payload)).toEqual({ iss: 'TEAM123456', iat: 1_700_000_000 });
    const valid = crypto.verify(
      'sha256',
      Buffer.from(`${header}.${payload}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(signature, 'base64url'),
    );
    expect(valid).toBe(true);
  });
});

describe('buildApnsRequest', () => {
  it('baut die Anfrage für Produktion mit Thema, Push-Typ und Nutzlast inklusive Ziel-URL', () => {
    const request = buildApnsRequest(config, 'jwt-token', 'devicetoken1', {
      title: 'Titel',
      body: 'Text',
      data: { url: '/news/42' },
    });
    expect(request.host).toBe('api.push.apple.com');
    expect(request.path).toBe('/3/device/devicetoken1');
    expect(request.headers).toMatchObject({
      authorization: 'bearer jwt-token',
      'apns-topic': 'at.bfkdostpoelten.app',
      'apns-push-type': 'alert',
      'apns-priority': '10',
    });
    expect(JSON.parse(request.body)).toEqual({
      aps: { alert: { title: 'Titel', body: 'Text' }, sound: 'default' },
      url: '/news/42',
    });
  });

  it('schreibt den vom Capacitor-Plugin gelieferten Großbuchstaben-Hex-Token klein', () => {
    const request = buildApnsRequest(config, 'j', 'AB12CD', { title: 'A', body: 'B' });
    expect(request.path).toBe('/3/device/ab12cd');
  });

  it('nutzt für Sandbox-Builds den Entwicklungs-Server und lässt url ohne Daten weg', () => {
    const request = buildApnsRequest({ ...config, environment: 'sandbox' }, 'j', 't', { title: 'A', body: 'B' });
    expect(request.host).toBe('api.sandbox.push.apple.com');
    expect(JSON.parse(request.body)).not.toHaveProperty('url');
  });
});

describe('loadApnsConfig', () => {
  const base = { APNS_KEY_ID: 'K', APNS_TEAM_ID: 'T', APNS_KEY_P8: PEM, APNS_BUNDLE_ID: 'at.x' };

  it('liest die Werte aus der Umgebung, Standard ist Produktion', () => {
    expect(loadApnsConfig(base)).toMatchObject({ keyId: 'K', teamId: 'T', bundleId: 'at.x', environment: 'production' });
  });

  it('versteht den Schlüssel auch mit maskierten Zeilenumbrüchen (\\n) und die Sandbox-Einstellung', () => {
    const escaped = PEM.replace(/\n/g, '\\n');
    const result = loadApnsConfig({ ...base, APNS_KEY_P8: escaped, APNS_ENVIRONMENT: 'sandbox' });
    expect(result.privateKey).toBe(PEM);
    expect(result.environment).toBe('sandbox');
  });

  it('meldet eine fehlende Einstellung mit klarer Fehlermeldung', () => {
    expect(() => loadApnsConfig({ ...base, APNS_KEY_ID: undefined })).toThrow(/APNS_KEY_ID/);
  });
});

describe('sendPushToApnsTokens', () => {
  const tokens = [
    { id: 'a', token: 'tok-a' },
    { id: 'b', token: 'tok-b' },
    { id: 'c', token: 'tok-c' },
    { id: 'd', token: 'tok-d' },
  ];
  const payload = { title: 'T', body: 'B' };

  function run(responses: ApnsResponse[]) {
    const transport = vi.fn(async (_requests: ApnsRequest[]) => responses);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    return sendPushToApnsTokens(tokens, payload, { config, transport, nowSeconds: 1_700_000_000 }).finally(() =>
      errors.mockRestore(),
    );
  }

  it('zählt erfolgreiche Zustellungen und meldet abgemeldete oder ungültige Geräte als veraltet', async () => {
    const result = await run([
      { status: 200, body: '' },
      { status: 410, body: '{"reason":"Unregistered"}' },
      { status: 400, body: '{"reason":"BadDeviceToken"}' },
      { status: 403, body: '{"reason":"ExpiredProviderToken"}' },
    ]);
    expect(result.sent).toBe(1);
    // 403 ist ein Konfigurationsproblem, kein totes Gerät: dessen Token darf NICHT gelöscht werden.
    expect(result.staleIds).toEqual(['b', 'c']);
  });

  it('schickt alle Anfragen mit demselben Token-JWT und ohne Tokens gar keine', async () => {
    const transport = vi.fn(async (requests: ApnsRequest[]) => requests.map(() => ({ status: 200, body: '' })));
    const result = await sendPushToApnsTokens(tokens, payload, { config, transport, nowSeconds: 1_700_000_000 });
    expect(result).toEqual({ sent: 4, staleIds: [] });
    const requests = transport.mock.calls[0][0];
    expect(requests.map((r) => r.path)).toEqual(tokens.map((t) => `/3/device/${t.token}`));
    expect(new Set(requests.map((r) => r.headers.authorization)).size).toBe(1);

    const empty = vi.fn();
    expect(await sendPushToApnsTokens([], payload, { config, transport: empty })).toEqual({ sent: 0, staleIds: [] });
    expect(empty).not.toHaveBeenCalled();
  });

  it('wertet einen Netzwerkfehler (Status 0) nicht als veraltetes Gerät', async () => {
    const result = await run([
      { status: 0, body: 'connect ETIMEDOUT' },
      { status: 200, body: '' },
      { status: 200, body: '' },
      { status: 200, body: '' },
    ]);
    expect(result.sent).toBe(3);
    expect(result.staleIds).toEqual([]);
  });
});
