import crypto from 'crypto';

/** 256 Bit Zufall, base64url (43 Zeichen) - als Teil einer URL und als einziges Geheimnis des iCAL-Feeds. */
export function generateIcalToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/** Billige Formprüfung vor dem DB-Zugriff: Müll-Token gar nicht erst nachschlagen. */
export function isPlausibleIcalToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

/** https-Link (zum Kopieren) und webcal-Link (öffnet direkt die Kalender-App). */
export function buildIcalUrls(
  token: string,
  baseUrl: string = process.env.AUTH_URL ?? '',
): { https: string; webcal: string } {
  const base = baseUrl.replace(/\/$/, '');
  const https = `${base}/kalender/ics/u/${token}`;
  return { https, webcal: https.replace(/^https?:\/\//, 'webcal://') };
}
