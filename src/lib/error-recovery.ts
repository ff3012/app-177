/** Wartezeit nach einem automatischen Neuladen, in der kein weiteres automatisches Neuladen stattfindet (Schutz vor Endlosschleife). */
export const AUTO_RELOAD_COOLDOWN_MS = 30_000;

/**
 * Entscheidet, ob nach einem Client-Fehler (z. B. nicht ladbares JavaScript nach einem Deploy oder ein vom
 * Service Worker falsch ausgelieferter Offline-Stand) einmal automatisch neu geladen werden soll. Nur wenn das
 * letzte automatische Neuladen länger als die Wartezeit her ist (oder es noch keines gab) - sonst würde ein
 * dauerhafter Fehler die Seite in einer Schleife neu laden.
 */
export function shouldAutoReload(now: number, lastReloadAt: number | null): boolean {
  if (lastReloadAt === null || Number.isNaN(lastReloadAt)) return true;
  return now - lastReloadAt > AUTO_RELOAD_COOLDOWN_MS;
}
