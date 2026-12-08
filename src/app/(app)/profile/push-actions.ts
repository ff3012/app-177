'use server';

import { prisma } from '@/lib/db/prisma';
import { requireUser } from '@/lib/auth/session';

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export async function savePushSubscription(subscription: PushSubscriptionInput): Promise<void> {
  const user = await requireUser();

  // Der Endpoint allein ist kein Eigentumsnachweis - ein Angreifer, der den Endpoint eines anderen
  // Benutzers kennt (ohne diesen Browser zu besitzen), könnte sonst dessen Subscription per Upsert
  // stillschweigend auf sich umhängen. Gehört der Endpoint bereits jemand anderem, verweigern statt
  // umzuhängen.
  const existing = await prisma.pushSubscription.findUnique({ where: { endpoint: subscription.endpoint } });
  if (existing && existing.userId !== user.id) {
    throw new Error('Diese Push-Subscription gehört bereits einem anderen Benutzer.');
  }

  await prisma.pushSubscription.upsert({
    where: { endpoint: subscription.endpoint },
    create: {
      userId: user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    },
    update: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
  });
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  const user = await requireUser();
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
}

/**
 * Speichert das Geräte-Token der nativen App (Android: FCM-Token, iOS: roher APNs-Token). `platform` kommt vom
 * Client (Capacitor.getPlatform()) und entscheidet nur, über welchen Dienst der Server später sendet - ein
 * falscher Wert kann also nur die Zustellung an das eigene Gerät stören, nie fremde Daten berühren.
 */
export async function saveFcmToken(token: string, platform: 'ANDROID' | 'IOS' = 'ANDROID'): Promise<void> {
  const user = await requireUser();
  if (platform !== 'ANDROID' && platform !== 'IOS') {
    throw new Error('Unbekannte Plattform.');
  }
  const existing = await prisma.fcmToken.findUnique({ where: { token } });
  if (existing && existing.userId !== user.id) {
    throw new Error('Dieses FCM-Token gehört bereits einem anderen Benutzer.');
  }
  await prisma.fcmToken.upsert({
    where: { token },
    create: { userId: user.id, token, platform },
    update: { platform },
  });
}

export async function deleteFcmToken(token: string): Promise<void> {
  const user = await requireUser();
  await prisma.fcmToken.deleteMany({ where: { token, userId: user.id } });
}
