import { describe, expect, it } from 'vitest';
import { buildIcalUrls, generateIcalToken, isPlausibleIcalToken } from './ical-token';

describe('generateIcalToken', () => {
  it('liefert 43 URL-sichere Zeichen (256 Bit base64url) und jedes Mal einen anderen Wert', () => {
    const a = generateIcalToken();
    const b = generateIcalToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });
});

describe('isPlausibleIcalToken', () => {
  it('akzeptiert erzeugte Token und verwirft alles andere', () => {
    expect(isPlausibleIcalToken(generateIcalToken())).toBe(true);
    expect(isPlausibleIcalToken('kurz')).toBe(false);
    expect(isPlausibleIcalToken('a'.repeat(44))).toBe(false);
    expect(isPlausibleIcalToken(`${'a'.repeat(42)}!`)).toBe(false);
    expect(isPlausibleIcalToken('')).toBe(false);
  });
});

describe('buildIcalUrls', () => {
  it('baut https- und webcal-URL und entfernt einen abschließenden Slash der Basis', () => {
    const urls = buildIcalUrls('TOKEN', 'https://app.example.at/');
    expect(urls.https).toBe('https://app.example.at/kalender/ics/u/TOKEN');
    expect(urls.webcal).toBe('webcal://app.example.at/kalender/ics/u/TOKEN');
  });

  it('versteht auch eine http-Basis (lokale Entwicklung)', () => {
    expect(buildIcalUrls('T', 'http://localhost:3000').webcal).toBe('webcal://localhost:3000/kalender/ics/u/T');
  });
});
