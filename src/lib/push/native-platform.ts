import { Capacitor } from '@capacitor/core';

/**
 * Auf welcher nativen Plattform läuft die App gerade (Capacitor-Hülle)? `null` im normalen Browser/PWA, dort gilt
 * der Web-Push-Weg. Ersetzt die früheren, auf Android festgelegten `getPlatform() === 'android'`-Prüfungen, seit
 * die iOS-App ebenfalls nativen Push (APNs) bekommt.
 */
export function getNativePushPlatform(): 'ANDROID' | 'IOS' | null {
  if (!Capacitor.isNativePlatform()) return null;
  const platform = Capacitor.getPlatform();
  if (platform === 'android') return 'ANDROID';
  if (platform === 'ios') return 'IOS';
  return null;
}
