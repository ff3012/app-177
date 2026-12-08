import { sendPushToApnsTokens } from './apns-client';
import { sendPushToFcmTokens } from './fcm-client';
import type { PushPayload } from './web-push-client';

export interface NativePushToken {
  id: string;
  token: string;
  platform: 'ANDROID' | 'IOS';
}

type Sender = (
  tokens: { id: string; token: string }[],
  payload: PushPayload,
) => Promise<{ sent: number; staleIds: string[] }>;

/**
 * Verteiler für die App-Geräte (Tabelle FcmToken, trotz des Namens auch für iOS): Android-Tokens gehen über
 * Firebase Cloud Messaging, iOS-Tokens direkt an APNs. Ein Sendeweg ohne Tokens wird nicht aufgerufen, damit
 * ein nicht konfiguriertes APNs (oder FCM) nur dann stört, wenn es auch wirklich gebraucht würde. Ein Fehler
 * auf einem Weg wird geloggt und lässt die Zustellungen des anderen unberührt.
 */
export async function sendPushToNativeTokens(
  tokens: NativePushToken[],
  payload: PushPayload,
  senders: { fcm: Sender; apns: Sender } = { fcm: sendPushToFcmTokens, apns: sendPushToApnsTokens },
): Promise<{ sent: number; staleIds: string[] }> {
  const strip = ({ id, token }: NativePushToken) => ({ id, token });
  const android = tokens.filter((t) => t.platform === 'ANDROID').map(strip);
  const ios = tokens.filter((t) => t.platform === 'IOS').map(strip);

  const [fcmSettled, apnsSettled] = await Promise.allSettled([
    android.length > 0 ? senders.fcm(android, payload) : Promise.resolve({ sent: 0, staleIds: [] }),
    ios.length > 0 ? senders.apns(ios, payload) : Promise.resolve({ sent: 0, staleIds: [] }),
  ]);

  let sent = 0;
  const staleIds: string[] = [];
  for (const [label, settled] of [
    ['FCM', fcmSettled],
    ['APNs', apnsSettled],
  ] as const) {
    if (settled.status === 'fulfilled') {
      sent += settled.value.sent;
      staleIds.push(...settled.value.staleIds);
    } else {
      console.error(`${label}-Push-Versand fehlgeschlagen:`, settled.reason);
    }
  }
  return { sent, staleIds };
}
