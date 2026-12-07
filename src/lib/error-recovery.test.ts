import { describe, expect, it } from 'vitest';
import { AUTO_RELOAD_COOLDOWN_MS, shouldAutoReload } from './error-recovery';

describe('shouldAutoReload', () => {
  const now = 1_000_000;

  it('lädt beim ersten Fehler automatisch neu', () => {
    expect(shouldAutoReload(now, null)).toBe(true);
  });

  it('lädt nicht erneut neu, solange das letzte automatische Neuladen innerhalb der Wartezeit liegt (keine Schleife)', () => {
    expect(shouldAutoReload(now, now - 1000)).toBe(false);
    expect(shouldAutoReload(now, now - AUTO_RELOAD_COOLDOWN_MS)).toBe(false);
  });

  it('lädt wieder neu, wenn das letzte Neuladen länger als die Wartezeit her ist', () => {
    expect(shouldAutoReload(now, now - AUTO_RELOAD_COOLDOWN_MS - 1)).toBe(true);
  });

  it('behandelt einen unlesbaren gespeicherten Wert wie "noch nie neu geladen"', () => {
    expect(shouldAutoReload(now, Number.NaN)).toBe(true);
  });
});
